# EddysLiquor Rewards — Project Spec

## Concept & Vision
Eddy's Liquor Store loyalty/rewards web app for local San Francisco store. Customers create accounts, scan QR codes on purchases to earn points, redeem points for drinks & snacks, refer friends for bonus points, and browse a customer gallery. Simple, functional, community-driven.

## Store Info
- **Name:** Eddy's Liquor
- **Address:** 951 Irving St, San Francisco, CA 94122
- **Brand Color:** Deep red (#B22222) + warm cream + gold accents
- **Font:** Montserrat (headings) + Source Sans Pro (body)

## Tech Stack
- **Backend:** Node.js + Express + SQLite (better-sqlite3)
- **Frontend:** Vanilla HTML/CSS/JS (no frameworks)
- **Auth:** Session-based with bcrypt password hashing
- **QR Codes:** qrcode library (generates unique QR per user)
- **File Storage:** Local filesystem (uploads, DB)

## Features

### Customer Features
1. **Sign Up / Login** — email, password, name, phone
2. **Dashboard** — view points balance, tier, referral code
3. **Scan/Enter QR** — earn 1 point per dollar spent (manual amount entry)
4. **Reward Catalog** — browse drinks & snacks, redeem points
5. **Referral System** — share code, earn 50 points per successful referral
6. **Gallery** — browse customer photos (upload by admin, view by all)
7. **Profile** — edit info, view history

### Admin Features (simple panel)
1. **View customers** — name, email, points, referral count
2. **Add/Edit rewards** — name, point cost, category (drink/snack), image
3. **View redemptions history**
4. **Upload gallery photos**

## Data Models

### Users
- id, name, email, password_hash, phone, referral_code, referred_by, created_at

### Points Ledger
- id, user_id, amount, type (earn/redeem/referral_bonus), description, created_at

### Rewards
- id, name, point_cost, category (drink/snack), image_path, active, created_at

### Redemptions
- id, user_id, reward_id, points_spent, created_at

### Gallery
- id, image_path, caption, created_at

## Pages

### Customer (/)
- Hero with store branding + CTA to login/signup
- If logged in: redirect to /dashboard

### Login (/login)
- Email + password form

### Signup (/signup)
- Name, email, phone, password
- Optional referral code field

### Dashboard (/dashboard)
- Points balance prominently displayed
- Referral code with share button
- Quick "Earn Points" and "Redeem Rewards" buttons

### Earn (/earn)
- Form to enter purchase amount
- Generates or shows QR code
- Confirms points earned

### Rewards (/rewards)
- Grid of available rewards
- Filter by drink/snack
- Click to redeem (if enough points)

### Gallery (/gallery)
- Masonry or grid of customer photos
- Simple, no upload (admin-only uploads for now)

### Admin (/admin)
- Basic CRUD for rewards
- Customer list
- Redemption history

## Design
- Deep red (#B22222) primary, gold (#D4A843) accents, cream (#FAF7F2) background
- Montserrat bold headings, Source Sans Pro body
- Cards with soft shadows, rounded corners (12px)
- Hover states on all interactive elements

## Security
- Passwords hashed with bcrypt
- Sessions stored server-side
- CSRF protection on forms
- Input sanitization

## Port
- Server runs on port 3000
- Local: http://localhost:3000