import fs from 'fs';
import path from 'path';
import {
  GetCommand,
  PutCommand,
  UpdateCommand,
  DeleteCommand,
  QueryCommand,
  ScanCommand,
  TransactWriteCommand,
} from '@aws-sdk/lib-dynamodb';

type Item = Record<string, any>;

const TABLE_KEYS: Record<string, { pk: string; sk?: string }> = {
  Users: { pk: 'userId' },
  Organizations: { pk: 'organizationId' },
  CollectionCenters: { pk: 'collectionCenterId' },
  Shelters: { pk: 'shelterId' },
  Donations: { pk: 'donationId' },
  Inventory: { pk: 'inventoryId' },
  Requirements: { pk: 'requirementId' },
  DeliveryTasks: { pk: 'taskId' },
  Reservations: { pk: 'reservationId' },
  Deliveries: { pk: 'deliveryId' },
  DeliveryEvents: { pk: 'eventId' },
  Notifications: { pk: 'notificationId' },
  EmergencyRequests: { pk: 'emergencyId' },
  VerificationTokens: { pk: 'tokenId' },
  AuditLogs: { pk: 'auditId' },
  IdempotencyKeys: { pk: 'idempotencyKey' },
};

function getLogicalTableName(fullTableName: string): string {
  for (const logical of Object.keys(TABLE_KEYS)) {
    if (fullTableName.endsWith(`-${logical}`) || fullTableName === logical) {
      return logical;
    }
  }
  return fullTableName;
}

function makeKeyString(tableName: string, keyObj: Item): string {
  const logical = getLogicalTableName(tableName);
  const schema = TABLE_KEYS[logical];
  if (!schema) return JSON.stringify(keyObj);
  const pkVal = keyObj[schema.pk];
  const skVal = schema.sk ? keyObj[schema.sk] : '';
  return `${pkVal}::${skVal}`;
}

function resolveName(
  token: string,
  names?: Record<string, string>
): string {
  if (token.startsWith('#') && names && names[token]) {
    return names[token];
  }
  return token;
}

function resolveValue(
  token: string,
  values?: Record<string, any>
): any {
  if (token.startsWith(':') && values && token in values) {
    return values[token];
  }
  return token;
}

function getNested(item: Item | undefined, path: string, names?: Record<string, string>): any {
  if (!item) return undefined;
  const parts = path.split('.').map((p) => resolveName(p.trim(), names));
  let cur: any = item;
  for (const part of parts) {
    if (cur === undefined || cur === null) return undefined;
    cur = cur[part];
  }
  return cur;
}

function evaluateCondition(
  item: Item | undefined,
  expr: string | undefined,
  names?: Record<string, string>,
  values?: Record<string, any>
): boolean {
  if (!expr) return true;
  const clauses = expr.split(/\s+AND\s+/i);
  for (const rawClause of clauses) {
    const clause = rawClause.trim().replace(/^\((.*)\)$/, '$1').trim();
    const attrNotExists = clause.match(/^attribute_not_exists\(([^)]+)\)$/i);
    if (attrNotExists) {
      const val = getNested(item, attrNotExists[1], names);
      if (val !== undefined) return false;
      continue;
    }
    const attrExists = clause.match(/^attribute_exists\(([^)]+)\)$/i);
    if (attrExists) {
      const val = getNested(item, attrExists[1], names);
      if (val === undefined) return false;
      continue;
    }
    const cmp = clause.match(/^([^\s<>=!]+)\s*(>=|<=|<>|=|>|<)\s*(.+)$/);
    if (cmp) {
      const left = getNested(item, cmp[1], names);
      const op = cmp[2];
      const right = resolveValue(cmp[3].trim(), values);
      if (op === '=') {
        if (left !== right) return false;
      } else if (op === '<>') {
        if (left === right) return false;
      } else if (op === '>=') {
        if (typeof left !== 'number' || left < right) return false;
      } else if (op === '<=') {
        if (typeof left !== 'number' || left > right) return false;
      } else if (op === '>') {
        if (typeof left !== 'number' || left <= right) return false;
      } else if (op === '<') {
        if (typeof left !== 'number' || left >= right) return false;
      }
      continue;
    }
  }
  return true;
}

function applyUpdateExpression(
  existing: Item | undefined,
  key: Item,
  expr: string,
  names?: Record<string, string>,
  values?: Record<string, any>
): Item {
  const updated: Item = existing ? structuredClone(existing) : { ...key };
  // Split SET and ADD sections
  const setMatch = expr.match(/SET\s+([\s\S]*?)(?=\s+ADD\s+|\s+REMOVE\s+|$)/i);
  const addMatch = expr.match(/ADD\s+([\s\S]*?)(?=\s+SET\s+|\s+REMOVE\s+|$)/i);

  if (setMatch) {
    const assignments = setMatch[1].split(',').map((s) => s.trim()).filter(Boolean);
    for (const assign of assignments) {
      const eqIdx = assign.indexOf('=');
      if (eqIdx === -1) continue;
      const lhs = resolveName(assign.slice(0, eqIdx).trim(), names);
      const rhs = assign.slice(eqIdx + 1).trim();

      const plusMatch = rhs.match(/^([^\s+-]+)\s*\+\s*([^\s+-]+)$/);
      const minusMatch = rhs.match(/^([^\s+-]+)\s*-\s*([^\s+-]+)$/);

      if (plusMatch) {
        const a = Number(getNested(updated, plusMatch[1], names) ?? 0);
        const b = Number(resolveValue(plusMatch[2], values) ?? 0);
        updated[lhs] = a + b;
      } else if (minusMatch) {
        const a = Number(getNested(updated, minusMatch[1], names) ?? 0);
        const b = Number(resolveValue(minusMatch[2], values) ?? 0);
        updated[lhs] = a - b;
      } else {
        updated[lhs] = resolveValue(rhs, values);
      }
    }
  }

  if (addMatch) {
    const additions = addMatch[1].split(',').map((s) => s.trim()).filter(Boolean);
    for (const addItem of additions) {
      const parts = addItem.trim().split(/\s+/);
      if (parts.length >= 2) {
        const field = resolveName(parts[0], names);
        const delta = Number(resolveValue(parts[1], values) ?? 0);
        updated[field] = Number(updated[field] ?? 0) + delta;
      }
    }
  }

  return updated;
}

export class InMemoryDynamoClient {
  private tables = new Map<string, Map<string, Item>>();
  private readonly persistPath: string | null;

  constructor() {
    this.persistPath =
      process.env.NODE_ENV === 'test' || process.env.VITEST
        ? null
        : path.resolve(process.cwd(), '../.dynamodb/local-db.json');
    this.loadFromDisk();
  }

  private loadFromDisk() {
    if (!this.persistPath) return;
    try {
      if (fs.existsSync(this.persistPath)) {
        const raw = fs.readFileSync(this.persistPath, 'utf-8');
        const parsed = JSON.parse(raw) as Record<string, Record<string, Item>>;
        for (const [tableName, records] of Object.entries(parsed)) {
          this.tables.set(tableName, new Map(Object.entries(records)));
        }
      }
    } catch {
      // Start fresh if snapshot is unreadable
    }
  }

  private saveToDisk() {
    if (!this.persistPath) return;
    try {
      const dir = path.dirname(this.persistPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const serializable: Record<string, Record<string, Item>> = {};
      for (const [tableName, tableMap] of this.tables.entries()) {
        serializable[tableName] = Object.fromEntries(tableMap.entries());
      }
      fs.writeFileSync(this.persistPath, JSON.stringify(serializable, null, 2));
    } catch {
      // Ignore non-fatal local snapshot write errors
    }
  }

  private getTable(name: string): Map<string, Item> {
    const logical = getLogicalTableName(name);
    if (!this.tables.has(logical)) {
      this.tables.set(logical, new Map());
    }
    return this.tables.get(logical)!;
  }

  public clearAll() {
    this.tables.clear();
    this.saveToDisk();
  }

  async send(command: any): Promise<any> {
    if (command instanceof GetCommand) {
      const { TableName, Key } = command.input;
      const table = this.getTable(TableName!);
      const k = makeKeyString(TableName!, Key!);
      const item = table.get(k);
      return { Item: item ? structuredClone(item) : undefined };
    }

    if (command instanceof PutCommand) {
      const { TableName, Item: newItem, ConditionExpression, ExpressionAttributeNames, ExpressionAttributeValues } = command.input;
      const table = this.getTable(TableName!);
      const k = makeKeyString(TableName!, newItem!);
      const existing = table.get(k);
      if (!evaluateCondition(existing, ConditionExpression, ExpressionAttributeNames, ExpressionAttributeValues)) {
        const err: any = new Error('ConditionalCheckFailedException');
        err.name = 'ConditionalCheckFailedException';
        throw err;
      }
      table.set(k, structuredClone(newItem!));
      this.saveToDisk();
      return {};
    }

    if (command instanceof UpdateCommand) {
      const {
        TableName,
        Key,
        UpdateExpression,
        ConditionExpression,
        ExpressionAttributeNames,
        ExpressionAttributeValues,
      } = command.input;
      const table = this.getTable(TableName!);
      const k = makeKeyString(TableName!, Key!);
      const existing = table.get(k);
      if (!evaluateCondition(existing, ConditionExpression, ExpressionAttributeNames, ExpressionAttributeValues)) {
        const err: any = new Error('ConditionalCheckFailedException');
        err.name = 'ConditionalCheckFailedException';
        throw err;
      }
      const updated = applyUpdateExpression(
        existing,
        Key!,
        UpdateExpression!,
        ExpressionAttributeNames,
        ExpressionAttributeValues
      );
      table.set(k, updated);
      this.saveToDisk();
      return { Attributes: structuredClone(updated) };
    }

    if (command instanceof DeleteCommand) {
      const { TableName, Key } = command.input;
      const table = this.getTable(TableName!);
      const k = makeKeyString(TableName!, Key!);
      table.delete(k);
      this.saveToDisk();
      return {};
    }

    if (command instanceof QueryCommand || command instanceof ScanCommand) {
      const {
        TableName,
        KeyConditionExpression,
        FilterExpression,
        ExpressionAttributeNames,
        ExpressionAttributeValues,
      } = command.input as any;
      const table = this.getTable(TableName!);
      let items = Array.from(table.values()).map((i) => structuredClone(i));
      if (KeyConditionExpression) {
        items = items.filter((item) =>
          evaluateCondition(item, KeyConditionExpression, ExpressionAttributeNames, ExpressionAttributeValues)
        );
      }
      if (FilterExpression) {
        items = items.filter((item) =>
          evaluateCondition(item, FilterExpression, ExpressionAttributeNames, ExpressionAttributeValues)
        );
      }
      return { Items: items, Count: items.length };
    }

    if (command instanceof TransactWriteCommand) {
      const { TransactItems } = command.input;
      const items = TransactItems || [];
      const reasons: { Code: string; Message?: string }[] = [];
      let failed = false;

      // Stage 1: Validate all conditions atomically
      const stagedOps: Array<{ table: Map<string, Item>; key: string; value: Item }> = [];

      for (const tx of items) {
        if (tx.ConditionCheck) {
          const { TableName, Key, ConditionExpression, ExpressionAttributeNames, ExpressionAttributeValues } = tx.ConditionCheck;
          const table = this.getTable(TableName!);
          const k = makeKeyString(TableName!, Key!);
          const existing = table.get(k);
          if (!evaluateCondition(existing, ConditionExpression, ExpressionAttributeNames, ExpressionAttributeValues)) {
            reasons.push({ Code: 'ConditionalCheckFailed', Message: `Condition failed on ${TableName}` });
            failed = true;
          } else {
            reasons.push({ Code: 'None' });
          }
        } else if (tx.Put) {
          const { TableName, Item: newItem, ConditionExpression, ExpressionAttributeNames, ExpressionAttributeValues } = tx.Put;
          const table = this.getTable(TableName!);
          const k = makeKeyString(TableName!, newItem!);
          const existing = table.get(k);
          if (!evaluateCondition(existing, ConditionExpression, ExpressionAttributeNames, ExpressionAttributeValues)) {
            reasons.push({ Code: 'ConditionalCheckFailed', Message: `Put condition failed on ${TableName}` });
            failed = true;
          } else {
            reasons.push({ Code: 'None' });
            stagedOps.push({ table, key: k, value: structuredClone(newItem!) });
          }
        } else if (tx.Update) {
          const { TableName, Key, UpdateExpression, ConditionExpression, ExpressionAttributeNames, ExpressionAttributeValues } = tx.Update;
          const table = this.getTable(TableName!);
          const k = makeKeyString(TableName!, Key!);
          const existing = table.get(k);
          if (!evaluateCondition(existing, ConditionExpression, ExpressionAttributeNames, ExpressionAttributeValues)) {
            reasons.push({ Code: 'ConditionalCheckFailed', Message: `Update condition failed on ${TableName}` });
            failed = true;
          } else {
            reasons.push({ Code: 'None' });
            const updated = applyUpdateExpression(
              existing,
              Key!,
              UpdateExpression!,
              ExpressionAttributeNames,
              ExpressionAttributeValues
            );
            stagedOps.push({ table, key: k, value: updated });
          }
        }
      }

      if (failed) {
        const err: any = new Error('TransactionCanceledException');
        err.name = 'TransactionCanceledException';
        err.CancellationReasons = reasons;
        throw err;
      }

      // Stage 2: Commit all staged writes atomically
      for (const op of stagedOps) {
        op.table.set(op.key, op.value);
      }
      this.saveToDisk();
      return {};
    }

    throw new Error(`Unsupported command in InMemoryDynamoClient: ${command?.constructor?.name}`);
  }
}
