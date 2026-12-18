# Smartan Rehab - Setup Guide

## Initial Setup

This guide walks you through setting up the Smartan Rehab development environment from scratch.

---

## Prerequisites

Before you begin, ensure you have the following installed:

- **Node.js**: v18.0.0 or higher ([Download](https://nodejs.org/))
- **npm** or **yarn**: Comes with Node.js
- **PostgreSQL**: v14.0 or higher ([Download](https://www.postgresql.org/download/))
- **Git**: For version control ([Download](https://git-scm.com/))
- **VS Code** (recommended): With ESLint and Prettier extensions

---

## Step 1: Clone the Repository

```bash
git clone <repository-url>
cd doctorapp
```

---

## Step 2: Install Dependencies

```bash
npm install
```

This will install all required packages for the Next.js app, Prisma, and other dependencies.

---

## Step 3: Configure Environment Variables

1. **Copy the example environment file:**
   ```bash
   cp .env.example .env.local
   ```

2. **Edit `.env.local` with your configuration:**
   ```env
   # Database
   DATABASE_URL="postgresql://username:password@localhost:5432/smartan_rehab"

   # Auth
   AUTH_SECRET="your-super-secret-key-change-this"
   JWT_SECRET="your-jwt-secret-change-this"

   # App
   NEXT_PUBLIC_APP_URL="http://localhost:3000"
   ```

---

## Step 4: Set Up PostgreSQL Database

### Create the Database

```bash
# Using psql
psql -U postgres

# In psql, run:
CREATE DATABASE smartan_rehab;
CREATE USER smartan_user WITH ENCRYPTED PASSWORD 'your_password';
GRANT ALL PRIVILEGES ON DATABASE smartan_rehab TO smartan_user;

# Exit psql
\q
```

Alternatively, using the command line:
```bash
createdb smartan_rehab
```

### Update DATABASE_URL

Make sure your `.env.local` file has the correct connection string:
```env
DATABASE_URL="postgresql://smartan_user:your_password@localhost:5432/smartan_rehab"
```

---

## Step 5: Run Database Migrations

```bash
# Generate Prisma client
npx prisma generate

# Run migrations
npx prisma migrate dev --name init

# This will:
# 1. Create all tables from schema.prisma
# 2. Generate Prisma client types
# 3. Apply the migration
```

---

## Step 6: Seed the Database (Optional)

Create a seed script to populate initial data:

```bash
# Create seed file (if not exists)
touch prisma/seed.ts

# Run seed
npx prisma db seed
```

See [Database Documentation](./DATABASE.md) for seed script examples.

---

## Step 7: Run the Development Server

```bash
npm run dev
```

The app will be available at [http://localhost:3000](http://localhost:3000)

---

## Step 8: Verify Setup

1. **Open the app** in your browser
2. **Navigate to** `/sign-in/physio`
3. **Verify** that the page loads correctly
4. **Check database connection** in the terminal logs

---

## Troubleshooting

### Database Connection Issues

**Error:** `Can't reach database server`

**Solution:**
- Ensure PostgreSQL is running: `pg_ctl status`
- Check connection string in `.env.local`
- Verify database exists: `psql -l`

### Migration Errors

**Error:** `Migration failed to apply`

**Solution:**
```bash
# Reset database (dev only - will delete all data)
npx prisma migrate reset

# Re-run migrations
npx prisma migrate dev
```

### Port Already in Use

**Error:** `Port 3000 is already in use`

**Solution:**
```bash
# Find and kill process on port 3000
# macOS/Linux
lsof -ti:3000 | xargs kill -9

# Windows
netstat -ano | findstr :3000
taskkill /PID <PID> /F
```

---

## Next Steps

1. Review the [Project Structure](../PROJECT_STRUCTURE.md)
2. Read the [Database Documentation](./DATABASE.md)
3. Understand [Access Control](./ACCESS_CONTROL.md)
4. Start building features (see build order in README)

---

## Development Tools

### Prisma Studio (Database GUI)

```bash
npx prisma studio
```

Opens a browser-based GUI at [http://localhost:5555](http://localhost:5555) to view and edit database records.

### Database Reset (Dev Only)

```bash
npx prisma migrate reset
```

Deletes all data and re-runs migrations. **Use with caution!**

### Generate Prisma Client

```bash
npx prisma generate
```

Re-generates TypeScript types after schema changes.

---

## Additional Configuration

### ESLint and Prettier

```bash
# Install ESLint extension in VS Code
# Install Prettier extension in VS Code

# Run linter
npm run lint

# Format code
npm run format
```

### TypeScript

```bash
# Type check
npm run type-check
```

---

## Team Onboarding

When onboarding a new team member:

1. Share this SETUP.md document
2. Provide access to the repository
3. Share `.env.local` values (securely, not in git)
4. Walk through the codebase structure
5. Assign a starter task from the build order

---

**You're all set!** Start building Smartan Rehab. 🚀
