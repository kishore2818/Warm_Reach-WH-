import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '../.env') });
dotenv.config();

export const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: parseInt(process.env.PORT || '4000', 10),
  AWS_REGION: process.env.AWS_REGION || 'ap-south-1',
  COGNITO_USER_POOL_ID: process.env.COGNITO_USER_POOL_ID || '',
  COGNITO_CLIENT_ID: process.env.COGNITO_CLIENT_ID || '',
  JWT_SECRET:
    process.env.JWT_SECRET || 'warmreach-dev-jwt-secret-change-in-production',
  CORS_ORIGIN: process.env.CORS_ORIGIN || 'http://localhost:3000',
  DYNAMODB_ENDPOINT: process.env.DYNAMODB_ENDPOINT || '',
  DYNAMODB_TABLE_PREFIX: process.env.DYNAMODB_TABLE_PREFIX || 'warmreach-dev',
  USE_IN_MEMORY_DB:
    process.env.USE_IN_MEMORY_DB ||
    (!process.env.DYNAMODB_ENDPOINT && !process.env.AWS_LAMBDA_FUNCTION_NAME
      ? 'true'
      : 'false'),
  S3_BUCKET_NAME: process.env.S3_BUCKET_NAME || '',
  SNS_TOPIC_ARN: process.env.SNS_TOPIC_ARN || '',
  EVENT_BUS_NAME: process.env.EVENT_BUS_NAME || '',
  RESERVATION_EXPIRY_MINUTES: parseInt(
    process.env.RESERVATION_EXPIRY_MINUTES || '30',
    10
  ),
  WEATHER_API_KEY: process.env.WEATHER_API_KEY || '',
  ROUTING_API_KEY: process.env.ROUTING_API_KEY || '',
  ENABLE_BEDROCK: process.env.ENABLE_BEDROCK === 'true',
  ENABLE_LIVE_LOCATION: process.env.ENABLE_LIVE_LOCATION === 'true',
};

export function tableName(logicalName: string): string {
  return `${env.DYNAMODB_TABLE_PREFIX}-${logicalName}`;
}
