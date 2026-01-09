#!/usr/bin/env node
/**
 * Claude Code Hook Script
 *
 * This script can be configured as a hook in Claude Code Desktop to
 * automatically send SMS notifications when Claude encounters blockers.
 *
 * Usage in Claude Code settings.json:
 * {
 *   "hooks": {
 *     "PreToolUse": [
 *       {
 *         "matcher": ".*",
 *         "command": "node /path/to/blocker-hook.js"
 *       }
 *     ]
 *   }
 * }
 */

import 'dotenv/config';

const SERVER_URL = process.env.SMS_RUNNER_URL || 'http://localhost:3847';

// Read hook input from stdin
let input = '';
process.stdin.on('data', chunk => {
  input += chunk;
});

process.stdin.on('end', async () => {
  try {
    const hookData = JSON.parse(input);

    // Check if this is a user-prompt event (Claude asking for input)
    // This happens when Claude uses certain patterns or tools
    if (hookData.tool_name === 'user_input' ||
        hookData.tool_name === 'ask_user' ||
        hookData.event === 'user_prompt') {

      const title = 'Claude needs input';
      const description = hookData.tool_input?.question ||
                         hookData.message ||
                         'Claude is waiting for your response.';
      const options = hookData.tool_input?.options || ['Continue', 'Stop', 'Skip'];

      // Create blocker via API
      const response = await fetch(`${SERVER_URL}/blocker`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          description,
          options,
          context: {
            tool: hookData.tool_name,
            session: hookData.session_id
          }
        })
      });

      if (!response.ok) {
        console.error('Failed to create blocker:', await response.text());
        process.exit(1);
      }

      const data = await response.json();
      console.log(`Blocker created: ${data.blocker.id}`);
    }

    // Allow the hook to continue (exit 0 = allow, exit 1 = block)
    process.exit(0);
  } catch (error) {
    // Don't block on errors - just log and continue
    console.error('Hook error:', error.message);
    process.exit(0);
  }
});
