import os from 'node:os';
import path from 'node:path';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {isDeepStrictEqual} from 'node:util';
const run=promisify(execFile);
export async function verifyCloudPlan(input,expected){
 const fn=process.env.PASS_LAMBDA_NAME;
 if(!fn)throw Error('Set PASS_LAMBDA_NAME and AWS_REGION, then restart the backend. See AWS-SETUP.md.');
 const dir=await mkdtemp(path.join(os.tmpdir(),'pass-lambda-'));
 try{
  await writeFile(path.join(dir,'event.json'),JSON.stringify(input));
  const args=['lambda','invoke','--function-name',fn,'--invocation-type','RequestResponse','--payload','fileb://event.json','--output','json','--no-cli-pager'];
  if(process.env.AWS_REGION)args.push('--region',process.env.AWS_REGION);
  args.push('response.json');
  const {stdout}=await run('aws',args,{cwd:dir,timeout:45000,windowsHide:true});
  const meta=JSON.parse(stdout);
  if(meta.FunctionError||meta.StatusCode!==200)throw Error('Lambda returned a function error. Check the deployed handler and CloudWatch logs.');
  const result=JSON.parse(await readFile(path.join(dir,'response.json'),'utf8'));
  if(!isDeepStrictEqual(result,expected))throw Error('The deployed planner differs from this release. Deploy index.mjs and try again.');
  return {engine:'AWS Lambda',functionName:fn,weight:result.weight,volume:result.volume,packages:result.rows.reduce((n,r)=>n+r.packs,0)};
 }catch(e){if(e.code==='ENOENT')throw Error('AWS CLI v2 is required on the backend computer.');if(e.stderr)throw Error('AWS invocation failed. Check your AWS CLI login, function name, region and lambda:InvokeFunction permission.');throw e}
 finally{await rm(dir,{recursive:true,force:true})}
}
export async function uploadManifest(bytes,stem){
 const bucket=process.env.PASS_MANIFEST_BUCKET;
 if(!bucket)throw Error('Set PASS_MANIFEST_BUCKET to your private S3 bucket and restart the backend. See AWS-SETUP.md.');
 const key='manifests/'+stem+'.pdf',dir=await mkdtemp(path.join(os.tmpdir(),'pass-s3-'));
 try{
  await writeFile(path.join(dir,'manifest.pdf'),bytes);
  const args=['s3api','put-object','--bucket',bucket,'--key',key,'--body','manifest.pdf','--content-type','application/pdf','--output','json','--no-cli-pager'];
  if(process.env.AWS_REGION)args.push('--region',process.env.AWS_REGION);
  await run('aws',args,{cwd:dir,timeout:45000,windowsHide:true});return {location:'s3://'+bucket+'/'+key};
}catch(e){
 console.error('S3 upload error:', e.stderr || e.message);
 console.error('Error code:', e.code);
 console.error('Process killed:', e.killed);
 throw Error('S3 upload failed. Check the server terminal for details.');
} finally{await rm(dir,{recursive:true,force:true})}
}
