import {
  GetCommand,
  PutCommand,
  UpdateCommand,
  DeleteCommand,
  ScanCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb';
import { getDocClient } from './dynamoClient';
import { tableName } from '../config/env';

export async function getItem<T>(logicalTable: string, key: Record<string, any>): Promise<T | null> {
  const res = await getDocClient().send(
    new GetCommand({
      TableName: tableName(logicalTable),
      Key: key,
    })
  );
  return (res.Item as T) ?? null;
}

export async function putItem<T extends Record<string, any>>(
  logicalTable: string,
  item: T,
  conditionExpression?: string
): Promise<T> {
  await getDocClient().send(
    new PutCommand({
      TableName: tableName(logicalTable),
      Item: item,
      ...(conditionExpression ? { ConditionExpression: conditionExpression } : {}),
    })
  );
  return item;
}

export async function listAll<T>(logicalTable: string): Promise<T[]> {
  const res = await getDocClient().send(
    new ScanCommand({
      TableName: tableName(logicalTable),
    })
  );
  return (res.Items as T[]) ?? [];
}

export async function queryByIndex<T>(
  logicalTable: string,
  indexName: string,
  keyConditionExpression: string,
  expressionAttributeValues: Record<string, any>,
  expressionAttributeNames?: Record<string, string>
): Promise<T[]> {
  const res = await getDocClient().send(
    new QueryCommand({
      TableName: tableName(logicalTable),
      IndexName: indexName,
      KeyConditionExpression: keyConditionExpression,
      ExpressionAttributeValues: expressionAttributeValues,
      ...(expressionAttributeNames ? { ExpressionAttributeNames: expressionAttributeNames } : {}),
    })
  );
  return (res.Items as T[]) ?? [];
}

export async function updateItem(
  logicalTable: string,
  key: Record<string, any>,
  updateExpression: string,
  expressionAttributeValues: Record<string, any>,
  expressionAttributeNames?: Record<string, string>,
  conditionExpression?: string
) {
  const res = await getDocClient().send(
    new UpdateCommand({
      TableName: tableName(logicalTable),
      Key: key,
      UpdateExpression: updateExpression,
      ExpressionAttributeValues: expressionAttributeValues,
      ...(expressionAttributeNames ? { ExpressionAttributeNames: expressionAttributeNames } : {}),
      ...(conditionExpression ? { ConditionExpression: conditionExpression } : {}),
      ReturnValues: 'ALL_NEW',
    })
  );
  return res.Attributes;
}

export async function deleteItem(logicalTable: string, key: Record<string, any>) {
  await getDocClient().send(
    new DeleteCommand({
      TableName: tableName(logicalTable),
      Key: key,
    })
  );
}
