# CampZaar backend

Express API and WebSocket server backed by MongoDB. Configure MongoDB Atlas (or another reachable MongoDB deployment) before starting the server.

## Local development

Requirements: Node.js 20.19+ and npm.

1. Copy `.env.example` to `.env`.
2. Set `MONGO_URI` to your MongoDB connection string and replace `JWT_SECRET` with a private random value.
3. Set `FRONTEND_URL=http://localhost:3000`.
4. Run:

```powershell
npm install
npm run dev
```

The API listens on port `4000` by default. `GET /health` checks server availability; the process only starts listening after MongoDB connects.

## MongoDB Atlas setup

1. Create a MongoDB Atlas project and cluster.
2. Create a database user with access to the CampZaar database.
3. Configure Atlas Network Access for the backend host. For local development, allow your current public IP; avoid opening access to every IP unless the hosting provider requires it and you understand the risk.
4. Copy the application connection string into `MONGO_URI`. URL-encode special characters in the database user's password.
5. Keep the connection string and signing secret in the hosting provider's secret/environment settings, never in source control.

MongoDB stores users, listings, listing likes, startups, startup upvotes, reviews, conversations, and messages. The previous local SQLite file is no longer used and is not automatically migrated; export/import any data you need to keep before removing it.

Listing photos are stored in the listing document as resized JPEG data URLs. The API accepts up to five photos per listing and allows request bodies up to 8 MB so those uploads can reach the database.

## Sale confirmation emails

The seller can start a sale confirmation from a listing conversation. The API sends a separate six-digit OTP to each participant through Resend; both must enter their own code within 10 minutes before the listing is marked sold and that conversation is closed. Codes are HMAC-hashed in MongoDB, expire after 10 minutes, and allow at most five attempts per participant.

Create and verify a sender domain in Resend, then configure `RESEND_API_KEY` and `EMAIL_FROM` in the backend environment. `EMAIL_FROM` must use the verified sender address, for example `CampZaar <no-reply@your-verified-domain.com>`. The repository does not contain these values. On Render, set them in the `campzaar-api` service's Environment settings. If they are missing, the confirmation endpoint returns a configuration error rather than exposing or bypassing the OTP.

## Deploying the API to Render

The repository root `render.yaml` defines the API service, health check, build/start commands, and production environment. In Render, create a **Blueprint** from this GitHub repository and provide:

- `MONGO_URI`: Atlas connection string
- `FRONTEND_URL`: exact deployed frontend origin (no path), such as `https://campzaar-marketplace.vercel.app`

Render generates `JWT_SECRET` for the service. Set `NODE_ENV=production` is already configured. After deployment, verify `https://<your-render-api-host>/health` returns `{"status":"ok"}`. If the Vercel domain changes, update `FRONTEND_URL` and redeploy the API.

If configuring a Node service manually instead, use root directory `campzaar-backend`, build command `npm ci`, and start command `npm start`.

The server uses the host-provided `PORT`, enables CORS only for the configured frontend origin(s), and serves WebSockets at `/ws`. Use the HTTPS/WSS URLs provided by your host.

## Deploying the frontend

Set these variables in the frontend host's **build-time** environment:

- `REACT_APP_API_URL=https://<your-api-host>/api`
- `REACT_APP_WS_URL=wss://<your-api-host>/ws`

Build the `campzaar-frontend` app with `npm install` and `npm run build`. After changing these values, trigger a new frontend build because Create React App embeds them at build time.

## API

- `/api/auth`: register, login, current user, profile updates
- `/api/listings`: search, pagination, listing CRUD, and likes
- `/api/conversations`: conversations, messages, and two-party email OTP sale confirmation
- `/api/rentals`: date availability and renter/owner booking requests
- `/api/users`: public profile and reviews
- `/api/startups`: startup directory, submissions, and upvotes
- `/ws`: authenticated real-time chat

All protected HTTP requests use `Authorization: Bearer <token>`. Set `FRONTEND_URL` to a comma-separated list if the deployment uses more than one trusted frontend origin.
