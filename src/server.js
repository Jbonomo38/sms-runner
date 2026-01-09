#!/usr/bin/env node
import 'dotenv/config';
import express from 'express';
import bodyParser from 'body-parser';
import { initStore, createBlocker, resolveLatestBlocker, getPendingBlockers, getBlocker, resolveBlocker } from './store.js';
import { initSMS, sendBlockerNotification, sendSMS } from './sms.js';

const app = express();
app.use(bodyParser.urlencoded({ extended: false }));
app.use(bodyParser.json());

const PORT = process.env.PORT || 3847;

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Create a new blocker (called by Claude Code hooks)
app.post('/blocker', async (req, res) => {
  try {
    const { title, description, options = ['Yes', 'No'], context = {}, callbackUrl } = req.body;

    if (!title || !description) {
      return res.status(400).json({ error: 'title and description are required' });
    }

    const blocker = await createBlocker({ title, description, options, context, callbackUrl });

    // Send SMS notification
    try {
      await sendBlockerNotification(blocker);
      console.log(`[SMS] Sent notification for blocker ${blocker.id}`);
    } catch (smsError) {
      console.error(`[SMS] Failed to send notification:`, smsError.message);
    }

    res.json({ success: true, blocker });
  } catch (error) {
    console.error('[API] Error creating blocker:', error);
    res.status(500).json({ error: error.message });
  }
});

// Get all pending blockers
app.get('/blockers', async (req, res) => {
  try {
    const blockers = await getPendingBlockers();
    res.json({ blockers });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get specific blocker
app.get('/blocker/:id', async (req, res) => {
  try {
    const blocker = await getBlocker(req.params.id);
    if (!blocker) {
      return res.status(404).json({ error: 'Blocker not found' });
    }
    res.json({ blocker });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Resolve a blocker manually
app.post('/blocker/:id/resolve', async (req, res) => {
  try {
    const { response } = req.body;
    const blocker = await resolveBlocker(req.params.id, response);
    if (!blocker) {
      return res.status(404).json({ error: 'Blocker not found' });
    }
    res.json({ success: true, blocker });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Long-poll endpoint for Claude Code to wait for resolution
app.get('/blocker/:id/wait', async (req, res) => {
  const timeout = parseInt(req.query.timeout) || 300000; // 5 min default
  const startTime = Date.now();
  const checkInterval = 1000; // Check every second

  const checkResolution = async () => {
    const blocker = await getBlocker(req.params.id);

    if (!blocker) {
      return res.status(404).json({ error: 'Blocker not found' });
    }

    if (blocker.status === 'resolved') {
      return res.json({ resolved: true, blocker });
    }

    if (Date.now() - startTime >= timeout) {
      return res.json({ resolved: false, timeout: true, blocker });
    }

    setTimeout(checkResolution, checkInterval);
  };

  checkResolution();
});

// Twilio webhook for incoming SMS
app.post('/sms/webhook', async (req, res) => {
  try {
    const { Body: messageBody, From: fromNumber } = req.body;
    console.log(`[SMS] Received from ${fromNumber}: ${messageBody}`);

    // Parse the response
    const trimmedBody = messageBody.trim();
    let response = trimmedBody;
    let blockerId = null;

    // Check if response includes blocker ID (format: "ABC123: response" or just "response")
    const idMatch = trimmedBody.match(/^([A-Z0-9]{6}):\s*(.+)$/i);
    if (idMatch) {
      blockerId = idMatch[1].toUpperCase();
      response = idMatch[2];
    }

    // If it's a number, try to map it to an option
    const pending = await getPendingBlockers();
    const targetBlocker = blockerId
      ? pending.find(b => b.id === blockerId)
      : pending[pending.length - 1];

    if (!targetBlocker) {
      await sendSMS('No pending blockers found.');
      return res.send('<Response></Response>');
    }

    // If response is a number, map to option
    const optionIndex = parseInt(response);
    if (!isNaN(optionIndex) && optionIndex >= 1 && optionIndex <= targetBlocker.options.length) {
      response = targetBlocker.options[optionIndex - 1];
    }

    // Resolve the blocker
    const resolved = await resolveBlocker(targetBlocker.id, response);
    console.log(`[SMS] Resolved blocker ${resolved.id} with: ${response}`);

    // Send confirmation
    await sendSMS(`Blocker #${resolved.id} resolved with: ${response}`);

    // If there's a callback URL, notify it
    if (resolved.callbackUrl) {
      try {
        await fetch(resolved.callbackUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ blocker: resolved })
        });
      } catch (callbackError) {
        console.error('[Callback] Failed:', callbackError.message);
      }
    }

    // Twilio expects TwiML response
    res.set('Content-Type', 'text/xml');
    res.send('<Response></Response>');
  } catch (error) {
    console.error('[Webhook] Error:', error);
    res.set('Content-Type', 'text/xml');
    res.send('<Response></Response>');
  }
});

async function start() {
  console.log('[SMS Runner] Starting server...');

  // Initialize store
  await initStore();
  console.log('[Store] Initialized');

  // Initialize SMS (optional - will init on first send if not done here)
  try {
    initSMS();
    console.log('[SMS] Twilio client initialized');
  } catch (error) {
    console.warn('[SMS] Twilio not configured:', error.message);
    console.warn('[SMS] SMS notifications will fail until configured');
  }

  app.listen(PORT, () => {
    console.log(`[Server] Listening on port ${PORT}`);
    console.log(`[Server] Create blockers: POST http://localhost:${PORT}/blocker`);
    console.log(`[Server] SMS webhook: POST http://localhost:${PORT}/sms/webhook`);
  });
}

start().catch(console.error);
