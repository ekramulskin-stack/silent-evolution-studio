# Silent Evolution Studio — Full-Stack Deployment Kit (Concept 3: Aurelia Avant-Garde)

## Quick Start
1. Install Node.js 18+ and run:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in your `JWT_SECRET`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `ADMIN_PASSWORD`.
3. Start the server:
   ```bash
   npm start
   ```
4. Open `http://localhost:4000` in your browser.

## Included Modules
- **Frontend (`public/index.html`)**: Concept 3 Aurelia Avant-Garde luxury black-and-gold UI with Home, Services, Portfolio Upload, Pricing, Auth, Customer Dashboard, Admin Dashboard, Razorpay Checkout, and Contact/Support.
- **Secure Backend (`server.js` + `db.js`)**: Express API with Helmet, rate limiting, bcryptjs + JWT RBAC auth, Multer media uploads, SQLite persistence, and Razorpay server-side Order creation + HMAC-SHA256 payment signature verification.
