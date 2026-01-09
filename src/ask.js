#!/usr/bin/env node
/**
 * Simple blocker script for inline use
 *
 * Usage:
 *   node ask.js "Should I deploy?" "Yes" "No" "Later"
 *
 * This creates a blocker, sends an SMS, and waits for a response.
 * The response is printed to stdout when received.
 *
 * Perfect for use in shell scripts or as a Claude Code tool.
 */

import 'dotenv/config';
import { initStore, createBlocker, getBlocker } from './store.js';
import { sendBlockerNotification } from './sms.js';

const args = process.argv.slice(2);

if (args.length === 0) {
  console.error('Usage: ask.js <question> [option1] [option2] ...');
  process.exit(1);
}

const question = args[0];
const options = args.slice(1);

if (options.length === 0) {
  options.push('Yes', 'No');
}

async function main() {
  await initStore();

  const blocker = await createBlocker({
    title: 'Decision Required',
    description: question,
    options
  });

  // Send SMS
  try {
    await sendBlockerNotification(blocker);
    console.error(`[SMS sent] Blocker ID: ${blocker.id}`);
  } catch (error) {
    console.error(`[SMS failed] ${error.message}`);
    console.error(`Blocker ID: ${blocker.id}`);
    console.error('Waiting for response via other means...');
  }

  // Wait for resolution
  const checkResolution = async () => {
    const updated = await getBlocker(blocker.id);
    if (updated.status === 'resolved') {
      // Output just the response (clean for piping)
      console.log(updated.response);
      process.exit(0);
    }
    setTimeout(checkResolution, 1000);
  };

  checkResolution();
}

main().catch(error => {
  console.error('Error:', error.message);
  process.exit(1);
});
