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
