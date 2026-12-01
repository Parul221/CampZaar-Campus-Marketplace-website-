# CampZaar — Campus Marketplace

CampZaar is a MERN-style campus marketplace for students to buy and sell items, request rentals, message other users, and showcase student startups.

## Project structure

- `campzaar-frontend/` — React application
- `campzaar-backend/` — Express API, WebSocket chat, and MongoDB models

## Run locally

Requirements: Node.js 20.19+ and npm.

1. Configure `campzaar-backend/.env` using `campzaar-backend/.env.example`. Set your MongoDB Atlas `MONGO_URI`, a strong private `JWT_SECRET`, and `FRONTEND_URL=http://localhost:3000`.
2. In one terminal:

   ```powershell
   cd campzaar-backend
   npm install
   npm start
   ```

3. Configure `campzaar-frontend/.env` using `campzaar-frontend/.env.example`.
4. In another terminal:

   ```powershell
   cd campzaar-frontend
   npm install
   npm start
   ```

The app runs at `http://localhost:3000`; the API health endpoint is `http://localhost:4000/health`.

## Deployment

Deploy the backend and frontend separately. Set `MONGO_URI`, `JWT_SECRET`, `FRONTEND_URL`, and `PORT` in the backend host's environment settings. Set `REACT_APP_API_URL` and `REACT_APP_WS_URL` to the deployed API's HTTPS and WSS endpoints in the frontend build environment, then rebuild the frontend.

See [backend setup and deployment](./campzaar-backend/README.md) and [frontend setup](./campzaar-frontend/README.md) for details.

Never commit `.env` files or share database credentials. Existing local SQLite data is not automatically migrated to MongoDB.
