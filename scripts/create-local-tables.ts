import { CreateTableCommand, DynamoDBClient, ListTablesCommand } from '@aws-sdk/client-dynamodb';
import { TABLE_NAMES } from '@warmreach/shared';

const endpoint = process.env.DYNAMODB_ENDPOINT || 'http://localhost:8000';
const prefix = process.env.DYNAMODB_TABLE_PREFIX || 'warmreach-dev';

const client = new DynamoDBClient({
  region: process.env.AWS_REGION || 'ap-south-1',
  endpoint,
  credentials: { accessKeyId: 'local', secretAccessKey: 'local' },
});

const KEY_MAP: Record<string, string> = {
  Users: 'userId',
  Organizations: 'organizationId',
  CollectionCenters: 'collectionCenterId',
  Shelters: 'shelterId',
  Donations: 'donationId',
  Inventory: 'inventoryId',
  Requirements: 'requirementId',
  DeliveryTasks: 'taskId',
  Reservations: 'reservationId',
  Deliveries: 'deliveryId',
  DeliveryEvents: 'eventId',
  Notifications: 'notificationId',
  EmergencyRequests: 'emergencyId',
  VerificationTokens: 'tokenId',
  AuditLogs: 'auditId',
  IdempotencyKeys: 'idempotencyKey',
};

async function main() {
  const existing = await client.send(new ListTablesCommand({}));
  const existingSet = new Set(existing.TableNames || []);

  for (const [logical, pk] of Object.entries(KEY_MAP)) {
    const tableName = `${prefix}-${logical}`;
    if (existingSet.has(tableName)) {
      console.log(`Table exists: ${tableName}`);
      continue;
    }
    await client.send(
      new CreateTableCommand({
        TableName: tableName,
        BillingMode: 'PAY_PER_REQUEST',
        AttributeDefinitions: [{ AttributeName: pk, AttributeType: 'S' }],
        KeySchema: [{ AttributeName: pk, KeyType: 'HASH' }],
      })
    );
    console.log(`Created table: ${tableName}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
