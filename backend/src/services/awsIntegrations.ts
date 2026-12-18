import { v4 as uuidv4 } from 'uuid';
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { SNSClient, PublishCommand } from '@aws-sdk/client-sns';
import { EventBridgeClient, PutEventsCommand } from '@aws-sdk/client-eventbridge';
import { env } from '../config/env';
import { logger } from '../utils/logger';

const s3Client = env.S3_BUCKET_NAME ? new S3Client({ region: env.AWS_REGION }) : null;
const snsClient = env.SNS_TOPIC_ARN ? new SNSClient({ region: env.AWS_REGION }) : null;
const ebClient = env.EVENT_BUS_NAME ? new EventBridgeClient({ region: env.AWS_REGION }) : null;

export async function createPresignedUploadUrl(params: {
  fileName: string;
  contentType: string;
  purpose: 'DONATION' | 'DELIVERY_PROOF';
  userId: string;
}): Promise<{ uploadUrl: string; objectKey: string; mode: 's3' | 'local-fallback' }> {
  const safeName = params.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const objectKey = `${params.purpose.toLowerCase()}/${params.userId}/${uuidv4()}-${safeName}`;

  if (s3Client && env.S3_BUCKET_NAME) {
    const command = new PutObjectCommand({
      Bucket: env.S3_BUCKET_NAME,
      Key: objectKey,
      ContentType: params.contentType,
    });
    const uploadUrl = await getSignedUrl(s3Client, command, { expiresIn: 300 });
    return { uploadUrl, objectKey, mode: 's3' };
  }

  return {
    uploadUrl: `http://localhost:${env.PORT}/api/v1/uploads/local-mock/${encodeURIComponent(objectKey)}`,
    objectKey,
    mode: 'local-fallback',
  };
}

export async function createPresignedDownloadUrl(objectKey: string): Promise<string> {
  if (s3Client && env.S3_BUCKET_NAME) {
    const command = new GetObjectCommand({
      Bucket: env.S3_BUCKET_NAME,
      Key: objectKey,
    });
    return getSignedUrl(s3Client, command, { expiresIn: 300 });
  }
  return `http://localhost:${env.PORT}/api/v1/uploads/local-mock/${encodeURIComponent(objectKey)}`;
}

export async function publishSnsAlert(subject: string, message: string): Promise<void> {
  if (!snsClient || !env.SNS_TOPIC_ARN) {
    logger.info('SNS topic not configured; skipping email broadcast', { subject });
    return;
  }
  try {
    await snsClient.send(
      new PublishCommand({
        TopicArn: env.SNS_TOPIC_ARN,
        Subject: subject.slice(0, 100),
        Message: message,
      })
    );
  } catch (err) {
    logger.warn('SNS publish failed (non-fatal)', { error: (err as Error).message });
  }
}

export async function emitDomainEvent(detailType: string, detail: Record<string, unknown>): Promise<void> {
  if (!ebClient || !env.EVENT_BUS_NAME) {
    return;
  }
  try {
    await ebClient.send(
      new PutEventsCommand({
        Entries: [
          {
            EventBusName: env.EVENT_BUS_NAME,
            Source: 'warmreach.backend',
            DetailType: detailType,
            Detail: JSON.stringify(detail),
          },
        ],
      })
    );
  } catch (err) {
    logger.warn('EventBridge PutEvents failed (non-fatal)', { error: (err as Error).message });
  }
}
