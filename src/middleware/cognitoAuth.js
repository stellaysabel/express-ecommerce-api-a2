// src/middleware/cognitoAuth.js
require('dotenv').config();
const jwt = require('jsonwebtoken');
const jwkToPem = require('jwk-to-pem');
const https = require('https');

const region = process.env.COGNITO_REGION;
const userPoolId = process.env.COGNITO_USER_POOL_ID;
const clientId = process.env.COGNITO_CLIENT_ID; // your App Client (no secret) ID

const iss = `https://cognito-idp.${region}.amazonaws.com/${userPoolId}`;
const jwksUrl = `${iss}/.well-known/jwks.json`;

// simple in-memory cache
let pemsCache = null;
async function getPems() {
  if (pemsCache) return pemsCache;
  pemsCache = await new Promise((resolve, reject) => {
    https.get(jwksUrl, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        try {
          const { keys } = JSON.parse(data);
          const pems = {};
          for (const k of keys) pems[k.kid] = jwkToPem(k);
          resolve(pems);
        } catch (e) {
          reject(e);
        }
      });
    }).on('error', reject);
  });
  return pemsCache;
}

async function verifyIdToken(token) {
  const decodedHeader = jwt.decode(token, { complete: true });
  if (!decodedHeader || !decodedHeader.header) throw new Error('Bad JWT');
  const kid = decodedHeader.header.kid;

  const pems = await getPems();
  const pem = pems[kid];
  if (!pem) throw new Error('Unknown KID');

  // verify signature & standard claims
  const payload = jwt.verify(token, pem, {
    algorithms: ['RS256'],
    issuer: iss,
    audience: clientId, // aud must be your App Client ID
  });

  return payload; // contains sub, email, etc.
}

async function requireCognitoAuth(req, res, next) {
  try {
    const header = req.headers['authorization'] || '';
    const [, token] = header.split(' ');
    if (!token) return res.status(401).json({ error: 'Missing Bearer token' });

    const payload = await verifyIdToken(token);

    // normalise into req.user (what your code expects)
    req.user = {
      id: payload['cognito:username'] || payload.sub,
      email: payload.email,
    };
    next();
  } catch (e) {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}

module.exports = { requireCognitoAuth };
