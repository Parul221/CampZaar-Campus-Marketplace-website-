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

## Listing photos and chat

Listing photos are selected from the device (JPG, PNG, or WebP). The browser resizes them before upload, and the API stores the processed images with the listing in MongoDB; up to five photos can be added. Buyers can start a seller conversation from a listing, which opens that thread directly in Messages. Messages are persisted over the API, with WebSockets used for live updates. In a listing chat, the seller can initiate a sale confirmation; each participant must verify their own emailed OTP before the listing is marked sold and the conversation closes. This requires the backend email settings described in [the backend setup guide](../campzaar-backend/README.md#sale-confirmation-emails).

## Deploying the frontend to Vercel

1. Import this repository in Vercel and set the project **Root Directory** to `campzaar-frontend`.
2. Select Create React App (or configure `npm run build` with `build` as the output directory).
3. Add `REACT_APP_API_URL=https://<your-render-api-host>/api` to the Production environment. Optionally add `REACT_APP_WS_URL=wss://<your-render-api-host>/ws`; when omitted, the app derives the secure WebSocket URL from `REACT_APP_API_URL`.
4. Deploy and copy the frontend's exact production origin, for example `https://campzaar-marketplace.vercel.app`.
5. Set that origin as `FRONTEND_URL` in the Render API service. If using a custom frontend domain, include its exact origin too, comma-separated.

The root `vercel.json` rewrite supports direct navigation and refresh on React Router routes. These `REACT_APP_*` values are embedded at build time; redeploy after changing them. Do not put database credentials or `JWT_SECRET` in Vercel.
