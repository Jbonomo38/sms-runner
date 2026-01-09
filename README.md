# Claude SMS Runner

Let Claude Code Desktop run continuously by sending you SMS notifications when it hits blockers. Reply via text to keep things moving.

## How It Works

```
Claude Code hits a blocker → Server sends SMS → You reply → Claude continues
```

1. **Server** runs in the background, managing blockers and SMS
2. **CLI** lets you create blockers and trigger notifications
3. **Hooks** integrate with Claude Code Desktop for automatic detection
4. **Twilio webhook** receives your SMS replies and resolves blockers

## Quick Start

### 1. Install

```bash
cd sms-runner
npm install
```

### 2. Configure Twilio

1. Create a [Twilio account](https://www.twilio.com/try-twilio)
2. Get a phone number with SMS capability
3. Copy `.env.example` to `.env` and fill in your credentials:

```bash
cp .env.example .env
```

```env
TWILIO_ACCOUNT_SID=ACxxxxxxxxxxxxxxxxxx
TWILIO_AUTH_TOKEN=your_auth_token
TWILIO_PHONE_NUMBER=+1234567890
MY_PHONE_NUMBER=+1987654321
```

### 3. Start the Server

```bash
npm start
```

### 4. Expose for SMS Replies (optional)

For receiving SMS replies, expose your server with ngrok or similar:

```bash
ngrok http 3847
```

Then configure your Twilio phone number's webhook:
- Go to Twilio Console → Phone Numbers → Your Number
- Set "When a message comes in" to: `https://your-ngrok-url.ngrok.io/sms/webhook`

## Usage

### CLI Commands

```bash
# Send a blocker notification
npm run notify "Deploy to prod?" "Ready to deploy. Continue?" "Yes" "No" "Wait"

# Check pending blockers
npm run status

# Resolve a blocker manually
node src/cli.js resolve ABC123 "Yes"

# Test SMS connectivity
node src/cli.js test
```

### Inline Ask Script

For use in scripts or as a Claude Code tool:

```bash
# Ask a question and wait for response
node src/ask.js "Should I deploy to production?" "Yes" "No" "Cancel"
# Returns the response when received
```

### API Endpoints

```bash
# Create a blocker
curl -X POST http://localhost:3847/blocker \
  -H "Content-Type: application/json" \
  -d '{"title": "Deploy?", "description": "Ready to deploy", "options": ["Yes", "No"]}'

# Get pending blockers
curl http://localhost:3847/blockers

# Wait for resolution (long-poll)
curl "http://localhost:3847/blocker/ABC123/wait?timeout=60000"

# Resolve manually
curl -X POST http://localhost:3847/blocker/ABC123/resolve \
  -H "Content-Type: application/json" \
  -d '{"response": "Yes"}'
```

## SMS Format

When you receive a blocker notification:

```
[BLOCKER #ABC123]
Deploy to production?

The build passed and is ready for deployment.

Options:
1. Yes
2. No
3. Wait

Reply with number or custom response.
```

**Reply options:**
- `1` or `2` or `3` - Select an option
- `Yes` or any text - Custom response
- `ABC123: Yes` - Target a specific blocker (if multiple pending)

## Claude Code Integration

### Method 1: Manual (Recommended)

Add this to your workflow - when Claude needs a decision, run:

```bash
RESPONSE=$(node /path/to/sms-runner/src/ask.js "Your question?" "Option1" "Option2")
echo "User responded: $RESPONSE"
```

### Method 2: Claude Code Hooks

Add to your Claude Code `settings.json`:

```json
{
  "hooks": {
    "user_prompt": {
      "command": "node /path/to/sms-runner/src/hooks/blocker-hook.js"
    }
  }
}
```

### Method 3: HTTP API

From any script or tool, POST to the API:

```bash
curl -X POST http://localhost:3847/blocker \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Permission needed",
    "description": "Claude wants to modify config files",
    "options": ["Allow", "Deny", "Review first"]
  }'
```

## Running Continuously

### With PM2

```bash
npm install -g pm2
pm2 start src/server.js --name sms-runner
pm2 save
pm2 startup
```

### With systemd

Create `/etc/systemd/system/sms-runner.service`:

```ini
[Unit]
Description=Claude SMS Runner
After=network.target

[Service]
Type=simple
User=your-user
WorkingDirectory=/path/to/sms-runner
ExecStart=/usr/bin/node src/server.js
Restart=on-failure
EnvironmentFile=/path/to/sms-runner/.env

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable sms-runner
sudo systemctl start sms-runner
```

## Architecture

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│  Claude Code    │────▶│   SMS Runner    │────▶│     Twilio      │
│    Desktop      │     │     Server      │     │       SMS       │
└─────────────────┘     └─────────────────┘     └─────────────────┘
                               │ ▲                      │
                               │ │                      │
                               ▼ │                      │
                        ┌─────────────────┐            │
                        │   Local JSON    │            │
                        │    Database     │            │
                        └─────────────────┘            │
                                                       │
                        ┌─────────────────┐            │
                        │   Your Phone    │◀───────────┘
                        │    (SMS)        │
                        └─────────────────┘
```

## Troubleshooting

**SMS not sending?**
- Check your Twilio credentials in `.env`
- Run `node src/cli.js test` to verify

**Not receiving replies?**
- Ensure your webhook URL is configured in Twilio
- Check ngrok is running and URL matches
- Look at server logs for incoming webhook calls

**Multiple blockers?**
- Include the blocker ID in your reply: `ABC123: Yes`
- Without ID, the latest pending blocker is resolved

## License

MIT
