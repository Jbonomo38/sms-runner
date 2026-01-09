import twilio from 'twilio';

let client = null;

export function initSMS() {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;

  if (!accountSid || !authToken) {
    throw new Error('Missing TWILIO_ACCOUNT_SID or TWILIO_AUTH_TOKEN');
  }

  client = twilio(accountSid, authToken);
  return client;
}

export async function sendSMS(message) {
  if (!client) {
    initSMS();
  }

  const fromNumber = process.env.TWILIO_PHONE_NUMBER;
  const toNumber = process.env.MY_PHONE_NUMBER;

  if (!fromNumber || !toNumber) {
    throw new Error('Missing TWILIO_PHONE_NUMBER or MY_PHONE_NUMBER');
  }

  const result = await client.messages.create({
    body: message,
    from: fromNumber,
    to: toNumber
  });

  return result;
}

export async function sendBlockerNotification(blocker) {
  const message = `[BLOCKER #${blocker.id}]
${blocker.title}

${blocker.description}

Options:
${blocker.options.map((opt, i) => `${i + 1}. ${opt}`).join('\n')}

Reply with number or custom response.`;

  return sendSMS(message);
}
