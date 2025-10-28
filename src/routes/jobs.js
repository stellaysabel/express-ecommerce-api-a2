// src/routes/jobs.js
const express = require('express');
const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const { requireCognitoAuth } = require('../middleware/cognitoAuth');

const router = express.Router();

const REGION = process.env.AWS_REGION || 'ap-southeast-2';
const QUEUE_URL = process.env.JOBS_QUEUE_URL; // set in .env after you create the SQS queue
const sqs = new SQSClient({ region: REGION });

router.post('/enqueue', requireCognitoAuth, async (req, res) => {
  try {
    if (!QUEUE_URL) return res.status(500).json({ error: 'Queue URL not configured' });

    const { count = 10, ms = 60000 } = req.body || {};
    const jobs = Array.from({ length: Number(count) }, (_, i) => ({
      type: 'cpu',
      durationMs: Number(ms),
      idx: i,
      userId: req.user.id
    }));

    for (const j of jobs) {
      await sqs.send(new SendMessageCommand({
        QueueUrl: QUEUE_URL,
        MessageBody: JSON.stringify(j)
      }));
    }
    res.json({ enqueued: jobs.length, durationMs: Number(ms) });
  } catch (e) {
    console.error('enqueue error:', e);
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
