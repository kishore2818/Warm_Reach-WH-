import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { env } from '../config/env';
import { InMemoryDynamoClient } from './inMemoryDynamo';

let docClient: DynamoDBDocumentClient | InMemoryDynamoClient;
let inMemoryInstance: InMemoryDynamoClient | null = null;

export function getDocClient(): DynamoDBDocumentClient | InMemoryDynamoClient {
  if (docClient) return docClient;

  if (env.USE_IN_MEMORY_DB === 'true') {
    inMemoryInstance = new InMemoryDynamoClient();
    docClient = inMemoryInstance;
    return docClient;
  }

  const clientConfig: ConstructorParameters<typeof DynamoDBClient>[0] = {
    region: env.AWS_REGION,
  };

  if (env.DYNAMODB_ENDPOINT) {
    clientConfig.endpoint = env.DYNAMODB_ENDPOINT;
    clientConfig.credentials = {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID || 'local',
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || 'local',
    };
  }

  const rawClient = new DynamoDBClient(clientConfig);
  docClient = DynamoDBDocumentClient.from(rawClient, {
    marshallOptions: {
      removeUndefinedValues: true,
    },
  });

  return docClient;
}

export function resetInMemoryDb() {
  if (inMemoryInstance) {
    inMemoryInstance.clearAll();
  }
}
