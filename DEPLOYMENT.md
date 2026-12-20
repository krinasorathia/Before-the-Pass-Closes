## Live Website

[Launch SETU](https://setu-winter.duckdns.org)

# SETU — AWS Cloud Deployment

SETU is a winter supply-chain management platform designed to help mountain communities prepare for road closures and supply shortages.

## Deployment Architecture

- Cloud provider: Amazon Web Services
- Region: Asia Pacific (Sydney), ap-southeast-2
- Hosting: Amazon EC2
- Operating system: Ubuntu Linux
- Runtime: Node.js 24
- Reverse proxy: Nginx
- HTTPS: Let's Encrypt and Certbot
- Process management: systemd
- Primary database: SQLite

## AWS Services Integrated

| Service | Purpose |
|---|---|
| Amazon EC2 | Hosts the frontend and backend |
| AWS Lambda | Independently verifies supply allocation |
| Amazon S3 | Stores completed delivery manifests |
| Amazon SNS | Automatically distributes emergency email alerts |
| Amazon DynamoDB | Stores timestamped mission snapshots |
| AWS IAM | Provides role-based AWS resource permissions |
| AWS Systems Manager | Enables remote server management through Session Manager |

## Deployment Workflow

1. Launch an Ubuntu EC2 instance.
2. Attach an IAM instance profile with required permissions.
3. Configure inbound HTTP and HTTPS access.
4. Install Node.js, AWS CLI and Nginx.
5. Transfer the application package through private S3 storage.
6. Extract the application into /opt/setu/app.
7. Configure environment variables.
8. Run the application tests.
9. Configure systemd for automatic startup and recovery.
10. Configure Nginx to proxy requests to localhost:8080.
11. Install an HTTPS certificate using Certbot.
12. Install Chrome for PDF manifest generation.
13. Verify AWS integrations and application functionality.

## Environment Variables

| Variable | Purpose |
|---|---|
| AWS_REGION | AWS deployment region |
| PASS_LAMBDA_NAME | Allocation verification function |
| PASS_MANIFEST_BUCKET | Private manifest storage bucket |
| SETU_TOPIC | SNS emergency notification topic ARN |
| SETU_TABLE | DynamoDB mission snapshot table |
| SETU_ADMIN_PASSWORD | Private deployment administrator password |

## Security

- AWS credentials are not embedded in the source code.
- EC2 accesses AWS resources through its IAM instance role.
- HTTPS protects communication between clients and the server.
- Application access is controlled through user roles.
- Manifest storage uses a private S3 bucket.
- Sensitive configuration remains outside Git.

## Verification

The following integrations were tested on the deployed application:

- Lambda load verification
- S3 manifest upload and retrieval
- Automatic SNS emergency email notifications
- DynamoDB mission snapshot storage
- HTTPS connectivity
- PDF manifest generation
- Role-based application access

## Running Locally

Install Node.js 24 and execute:

    node server.mjs

Open http://127.0.0.1:8080

## Running Tests

    node --test

Refer to AWS-SETUP.md for additional AWS configuration instructions.
