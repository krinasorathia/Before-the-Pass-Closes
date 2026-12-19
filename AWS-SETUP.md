# Connect the Lambda you already created

Your Lambda test event exercises the allocation algorithm. The next step is to invoke that function with the current trip from the dashboard. In this setup the browser, Node server and SQLite database run on your laptop. Lambda independently calculates the load in AWS. S3 can hold final PDF manifests. No API Gateway or public function URL is needed.

## 1. Check the function in AWS

In the Lambda console, open your existing function. Copy its function name and region from its ARN. In **Code**, compare the deployed code with the included `index.mjs`. If this is the dedicated project planner and its code is older, keep a copy of the old code, paste this release's file and choose **Deploy**. Use a supported Node.js runtime such as 24.x, filename `index.mjs`, handler `index.handler`. The event is the plain contents of `sample-event.json`. Run **Test**. On the bundled example expect 636 kg and 2,300 L.

## 2. Sign in on Windows

Install AWS CLI v2. Open PowerShell in the extracted project directory.

```powershell
aws --version
aws configure list-profiles
```

Use the profile for the account that owns your function. If your organisation uses IAM Identity Center, its administrator supplies the start URL and SSO region. For a new SSO profile run:

```powershell
aws configure sso --profile pass-control
aws sso login --profile pass-control
```

If you have an existing profile or temporary credentials from a college AWS lab, use those. For a named profile:

```powershell
$env:AWS_PROFILE = "pass-control"
aws sts get-caller-identity
```

Set these two values in the same terminal. The values below are examples. Use your actual Lambda region and function name.

```powershell
$env:AWS_REGION = "ap-south-1"
$env:PASS_LAMBDA_NAME = "before-pass-mixed-load"
aws lambda invoke --region $env:AWS_REGION --function-name $env:PASS_LAMBDA_NAME --payload fileb://sample-event.json lambda-result.json
Get-Content lambda-result.json
```

A successful invocation has status 200, no FunctionError and a response containing rows, weight and volume. The caller needs `lambda:InvokeFunction` for that function ARN. This permission belongs to the CLI identity. The Lambda execution role controls what the function can do once invoked.

## 3. Run the connected demo

Stop any previously running server with Ctrl+C. In the same PowerShell terminal:

```powershell
npm start
```

Open http://127.0.0.1:8080. Under **Closure planning**, click **Verify current load with AWS Lambda**. The server sends the current selected villages, reports, constraints and overrides to AWS. It compares the entire returned plan with the local result. With PASS_LAMBDA_NAME set, confirming dispatch repeats this check and commits stock changes only after the plans agree and the workspace revision still matches. A failed call leaves the load awaiting approval.

AccessDenied: check the CLI identity, allowed function ARN, region and any lab restrictions. ResourceNotFound: check name and region. ExpiredToken: renew your session. A plan mismatch means the function uses different planning logic. For the offline/local demo, remove PASS_LAMBDA_NAME from the server environment and restart.

## 4. Optional private S3 manifest storage

Create or choose a private general-purpose S3 bucket in the same region. Keep Block Public Access enabled. Set the actual bucket name and restart the backend from this terminal.

```powershell
$env:PASS_MANIFEST_BUCKET = "your-existing-private-bucket"
npm start
```

On **Dispatch record**, confirm all receipt lines, then choose **Close trip and archive manifest**. Under **Completed trips**, select **Copy PDF to S3** and confirm. The app displays the object location after AWS acknowledges the upload. Open the bucket's manifests/ prefix to verify. A repeat upload uses the same object key. Bucket versioning, if enabled, retains previous object versions.

## Example caller policy

Ask your AWS administrator to grant only the permissions your demo uses. Replace the placeholders before use. Omit the S3 statement if using local PDF export only. A bucket using a customer-managed KMS key may require additional permissions from its administrator.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {"Effect":"Allow","Action":"lambda:InvokeFunction","Resource":"arn:aws:lambda:REGION:ACCOUNT_ID:function:FUNCTION_NAME"},
    {"Effect":"Allow","Action":"s3:PutObject","Resource":"arn:aws:s3:::BUCKET_NAME/manifests/*"}
  ]
}
```

AWS credentials stay in the local AWS CLI profile or temporary environment. Exclude credentials, lambda-result.json and data/ from Git. The server already binds to loopback. Public multi-user hosting would also require authentication, authorization and a shared database.

AWS references

- https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sso.html
- https://docs.aws.amazon.com/cli/latest/reference/lambda/invoke.html
- https://docs.aws.amazon.com/lambda/latest/dg/lambda-api-permissions-ref.html
- https://docs.aws.amazon.com/cli/latest/reference/s3api/put-object.html

For camp-specific supplies, deploy the updated `index.mjs` to your planner Lambda. The planner skips supplies the camp has not requested and accepts additions to the depot catalogue.

## Optional SETU stack

Settings now contains the Lambda check. The new SAM template is an optional deployment scaffold. Local dispatch uses the server and SQLite. The template provisions a separate JWT-protected planner API with Cognito, a private manifest bucket, DynamoDB snapshots, SNS and an optional hourly forecast watch. Use AWS CLI credentials and AWS SAM CLI with deployment permissions. Review resources and pricing before accepting deployment.

```powershell
aws sts get-caller-identity
sam validate --lint
sam build
sam deploy --guided
```

Set EnableWatch to DISABLED for the first deployment. Use Latitude and Longitude for a single location to monitor. The watch publishes to the stack topic when at least two weather thresholds are crossed. Confirm an email subscription to that topic through SNS to receive messages. With the watch enabled, repeated hourly alerts are possible. Check Lambda logs in CloudWatch.

Use your actual stack outputs in the PowerShell session that starts SETU. Use a Bedrock model ID or inference profile available to your account. The CLI identity needs invocation, publish, put-item and put-object permissions for the selected resources and bedrock:InvokeModel for the briefing.

```powershell
$env:AWS_REGION = "ap-south-1"
$env:PASS_LAMBDA_NAME = "LambdaName output"
$env:PASS_MANIFEST_BUCKET = "Bucket output"
$env:SETU_TABLE = "TableName output"
$env:SETU_TOPIC = "TopicArn output"
$env:SETU_MODEL = "your-enabled-model-id"
npm start
```

In Settings run Verify load with Lambda. In Scenarios test Bedrock, the SNS send button and DynamoDB snapshot individually. AWS actions transmit the shown mission summary, which can include camp names. DynamoDB holds summary snapshots. The local dashboard invokes the planner via CLI. The separate POST /plan API accepts the sample event as JSON with a valid user pool JWT. It does not host the local dashboard. Live deployment, accounts, subscriptions and production role enforcement require AWS setup. To remove a test stack, first preserve required data and empty the test bucket, then use sam delete with the correct stack name.
