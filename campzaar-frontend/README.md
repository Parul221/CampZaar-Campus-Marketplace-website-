# CampZaar frontend

React application for the CampZaar campus marketplace. The app uses the Express API for authentication, listings, profiles, startups, and chat.

## Local development

Requirements: Node.js 20.19+ and npm.

1. Copy `.env.example` to `.env`.
2. Set `REACT_APP_API_URL=http://localhost:4000/api` and `REACT_APP_WS_URL=ws://localhost:4000/ws`.
3. Start the backend with the MongoDB settings described in [the backend setup guide](../campzaar-backend/README.md).
4. Run:

```powershell
npm install
npm start
```

The development server opens at `http://localhost:3000`.

For production, set the API and WebSocket URLs to the deployed backend (`https://.../api` and `wss://.../ws`) in the frontend host's build environment, then rebuild the app.
