#!/usr/bin/env node
import 'dotenv/config';
import { initStore, createBlocker, getPendingBlockers, resolveBlocker, getBlocker, getAllBlockers, clearResolvedBlockers } from './store.js';
import { sendBlockerNotification, sendSMS } from './sms.js';

const args = process.argv.slice(2);
const command = args[0];

async function main() {
  await initStore();

  switch (command) {
    case 'notify':
    case 'block':
      await handleNotify();
      break;

    case 'status':
    case 'list':
      await handleStatus();
      break;

    case 'respond':
    case 'resolve':
      await handleResolve();
      break;

    case 'wait':
      await handleWait();
      break;

    case 'clear':
      await handleClear();
      break;

    case 'test':
      await handleTest();
      break;

    default:
      showHelp();
  }
}

async function handleNotify() {
  const title = args[1] || 'Decision Required';
  const description = args[2] || 'Claude needs your input to continue.';
  const options = args.slice(3);

  if (options.length === 0) {
    options.push('Yes', 'No', 'Skip');
  }

  const blocker = await createBlocker({ title, description, options });
  console.log(`Created blocker: ${blocker.id}`);

  try {
    await sendBlockerNotification(blocker);
    console.log('SMS notification sent!');
  } catch (error) {
    console.error('Failed to send SMS:', error.message);
  }

  console.log(`\nWaiting for response... (Ctrl+C to exit)`);
  console.log(`Or respond via: sms-runner respond ${blocker.id} "your response"`);

  // Poll for resolution
  const pollInterval = setInterval(async () => {
    const updated = await getBlocker(blocker.id);
    if (updated.status === 'resolved') {
      clearInterval(pollInterval);
      console.log(`\nResolved with: ${updated.response}`);
      console.log(updated.response); // Output just the response for piping
      process.exit(0);
    }
  }, 1000);
}

async function handleStatus() {
  const all = args.includes('--all') || args.includes('-a');
  const blockers = all ? await getAllBlockers() : await getPendingBlockers();

  if (blockers.length === 0) {
    console.log(all ? 'No blockers in history.' : 'No pending blockers.');
    return;
  }

  console.log(all ? 'All blockers:' : 'Pending blockers:');
  console.log('');

  for (const blocker of blockers) {
    const status = blocker.status === 'pending' ? '⏳' : '✓';
    console.log(`${status} [${blocker.id}] ${blocker.title}`);
    console.log(`   ${blocker.description}`);
    if (blocker.options.length > 0) {
      console.log(`   Options: ${blocker.options.join(', ')}`);
    }
    if (blocker.status === 'resolved') {
      console.log(`   Response: ${blocker.response}`);
    }
    console.log('');
  }
}

async function handleResolve() {
  const blockerId = args[1];
  const response = args.slice(2).join(' ');

  if (!blockerId || !response) {
    console.error('Usage: sms-runner resolve <blocker-id> <response>');
    process.exit(1);
  }

  const blocker = await resolveBlocker(blockerId.toUpperCase(), response);
  if (!blocker) {
    console.error(`Blocker ${blockerId} not found.`);
    process.exit(1);
  }

  console.log(`Resolved blocker ${blocker.id} with: ${response}`);
}

async function handleWait() {
  const blockerId = args[1];

  if (!blockerId) {
    console.error('Usage: sms-runner wait <blocker-id>');
    process.exit(1);
  }

  console.log(`Waiting for blocker ${blockerId} to be resolved...`);

  const pollInterval = setInterval(async () => {
    const blocker = await getBlocker(blockerId.toUpperCase());
    if (!blocker) {
      console.error(`Blocker ${blockerId} not found.`);
      process.exit(1);
    }
    if (blocker.status === 'resolved') {
      clearInterval(pollInterval);
      console.log(blocker.response);
      process.exit(0);
    }
  }, 1000);
}

async function handleClear() {
  await clearResolvedBlockers();
  console.log('Cleared resolved blockers.');
}

async function handleTest() {
  console.log('Sending test SMS...');
  try {
    await sendSMS('Test message from Claude SMS Runner. Reply "ok" to confirm.');
    console.log('Test SMS sent successfully!');
  } catch (error) {
    console.error('Failed to send test SMS:', error.message);
    process.exit(1);
  }
}

function showHelp() {
  console.log(`
Claude SMS Runner - Blocker notification system

Commands:
  notify <title> <description> [options...]   Create a blocker and send SMS
  status [--all]                              List pending (or all) blockers
  resolve <id> <response>                     Resolve a blocker manually
  wait <id>                                   Wait for a blocker to be resolved
  clear                                       Clear resolved blockers
  test                                        Send a test SMS

Examples:
  sms-runner notify "Deploy?" "Ready to deploy to production" "Yes" "No" "Wait"
  sms-runner status
  sms-runner resolve ABC123 "Yes"
  sms-runner wait ABC123

Environment variables (set in .env):
  TWILIO_ACCOUNT_SID     Your Twilio account SID
  TWILIO_AUTH_TOKEN      Your Twilio auth token
  TWILIO_PHONE_NUMBER    Your Twilio phone number
  MY_PHONE_NUMBER        Your personal phone number
  PORT                   Server port (default: 3847)
`);
}

main().catch(error => {
  console.error('Error:', error.message);
  process.exit(1);
});
