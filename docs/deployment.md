# WarmReach AWS Deployment Guide

## Prerequisites
- AWS CLI configured with appropriate permissions
- AWS SAM CLI installed (`sam --version`)
- Node.js 20+

## Step 1: Build Shared & Backend
```bash
npm install --workspaces --include-workspace-root
npm --workspace=shared run build
npm --workspace=backend run build
```

## Step 2: Deploy Backend Infrastructure via AWS SAM
```bash
cd infrastructure
sam build
sam deploy --guided
```
Note the CloudFormation outputs:
- `ApiEndpoint`
- `CognitoUserPoolId`
- `CognitoClientId`
- `MediaBucketName`
- `AlertsTopicArn`

## Step 3: Deploy Frontend via AWS Amplify Hosting
1. Connect your GitHub repository in the AWS Amplify Console.
2. Amplify automatically detects `amplify.yml` at the repo root.
3. Add environment variables in Amplify Console:
   - `NEXT_PUBLIC_API_URL=<ApiEndpoint from Step 2>`
   - `NEXT_PUBLIC_AWS_REGION=ap-south-1`
   - `NEXT_PUBLIC_COGNITO_USER_POOL_ID=<CognitoUserPoolId>`
   - `NEXT_PUBLIC_COGNITO_CLIENT_ID=<CognitoClientId>`

## Step 4: Post-Deployment Validation
- `curl <ApiEndpoint>/health` -> `{"status":"ok","dbMode":"dynamodb"}`
- Sign in on the Amplify URL and verify Donor, Center, Volunteer, Shelter, and Admin workflows.

## Step 5: Cleanup After Hackathon
```bash
sam delete --stack-name warmreach-dev
```
Empty the S3 media bucket before deleting if objects were uploaded.
