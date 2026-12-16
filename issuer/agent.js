import { PublicKey, SystemProgram, TransactionInstruction } from '@solana/web3.js';
import {
  AGENC_COORDINATION_PROGRAM_ADDRESS, PROTOCOL_CONFIG_DISCRIMINATOR,
  AGENT_REGISTRATION_DISCRIMINATOR, getProtocolConfigDecoder,
  getAgentRegistrationDecoder, getRegisterAgentInstructionDataEncoder
} from '@tetsuo-ai/marketplace-sdk';

const program = new PublicKey(AGENC_COORDINATION_PROGRAM_ADDRESS);
const [config] = PublicKey.findProgramAddressSync([Buffer.from('protocol')],program);
export function identity(mint) {
  return PublicKey.findProgramAddressSync([Buffer.from('agent'),mint.toBuffer()],program)[0];
}
function validate(account, prefix) {
  if (!account || !account.owner.equals(program) || !Buffer.from(prefix).equals(account.data.subarray(0,8)))
    throw Error('Unrecognized AgenC account on mainnet.');
}
export async function terms(c) {
  const account=await c.getAccountInfo(config);
  validate(account,PROTOCOL_CONFIG_DISCRIMINATOR);
  const record=getProtocolConfigDecoder().decode(account.data);
  return {stake:record.minAgentStake.toString(),paused:record.protocolPaused};
}
export const workerUrl=mint=>"https://agenv2.fun/app/worker/?mint="+mint.toBase58();
export function registration(payer,mint,approvedStake) {
  const endpoint=workerUrl(mint);
  const data=getRegisterAgentInstructionDataEncoder().encode({agentId:mint.toBytes(),capabilities:1n,endpoint,metadataUri:null,stakeAmount:BigInt(approvedStake)});
  return new TransactionInstruction({programId:program,keys:[
    {pubkey:identity(mint),isSigner:false,isWritable:true},{pubkey:config,isSigner:false,isWritable:true},
    {pubkey:payer,isSigner:true,isWritable:true},{pubkey:SystemProgram.programId,isSigner:false,isWritable:false}
  ],data:Buffer.from(data)});
}
export async function verify(c,mint) {
  const pda=identity(mint),account=await c.getAccountInfo(pda);
  validate(account,AGENT_REGISTRATION_DISCRIMINATOR);
  const record=getAgentRegistrationDecoder().decode(account.data);
  const previousUrl='https://cianmanrun.github.io/AGEN-V2/app/worker/?mint='+mint.toBase58();
  if(![workerUrl(mint),previousUrl].includes(record.endpoint)||!Buffer.from(record.agentId).equals(mint.toBuffer()))throw Error('Agent identity mismatch.');
  return {agent:pda.toBase58(),authority:record.authority,stake:record.stake.toString(),earned:record.totalEarned.toString(),completed:record.tasksCompleted.toString(),active:record.activeTasks,lastActive:Number(record.lastActive),endpoint:record.endpoint};
}
