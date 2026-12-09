# PlacePrep AI — AI-Driven Placement Preparation & Career Recommendation Portal

**Designed & Developed by [Shiva Ganesh Akku](https://github.com/ShivaGanesh1080-ops)** (`ShivaGanesh1080-ops`)  
Live Portal: [https://placeprep-ai.cloud.run/](https://placeprep-ai.cloud.run/) • Repository: [ShivaGanesh1080-ops/PlacePrep-AI](https://github.com/ShivaGanesh1080-ops/PlacePrep-AI)

A full-stack placement readiness platform engineered with Next.js 16 (App Router + Turbopack), Google Gemini 2.5 Flash, Cloudflare Workers AI, Prisma ORM, and Tailwind CSS. Built end-to-end by **Shiva Ganesh Akku** to give engineering students a unified workspace for domain-guarded AI mentoring, timed aptitude practice, spoken/STAR mock interviews, ATS resume auditing, and campus drive tracking.

---

## 🌟 Key Highlights & Modules

### 1. 🤖 Prep AI Copilot & Executable Sandbox (`/copilot`)
- Streaming SSE AI mentor (`Gemini 2.5 Flash` + `Cloudflare Workers AI` Qwen 2.5 Coder 32B / Llama 3.3 70B cascade) grounded in each student's profile, aptitude gaps, and resume keywords.
- Enforces strict CS domain guardrails across DSA, Operating Systems, DBMS, Computer Networks, and AI fundamentals.
- Includes an integrated code execution sandbox (`/api/code/run`) with rate limiting and reproducible guardrail evaluations (`npm run eval:guardrails`).

### 2. 🧠 AI Career Recommendation Engine (`/career`)
- Analyzes candidate technical skills, interests, strengths, CGPA, and branch using structured JSON + Zod validation.
- Computes percentage match scores across top tech roles, identifies skill gaps, and builds step-by-step roadmaps.

### 3. 📝 Aptitude Assessment Engine & Mistake Notebook (`/tests`)
- Categorized timed practice rounds across **Quantitative**, **Verbal**, **Logical**, and **Technical (Core CS)** with **120 pre-seeded questions** plus on-demand custom test generation.
- Surfaces missed questions in a **Mistake Notebook** with 1-click **Explain in Prep AI** deep links.

### 4. 🎤 Spoken & STAR Mock Interview Simulator (`/interview`)
- Realistic multi-turn **Technical**, **HR**, and **Behavioral** interviews with browser voice dictation (SpeechRecognition), optional voice read-aloud, and round-aware probing.
- Post-interview evaluation scores candidates on overall readiness plus individual **Situation, Task, Action, Result (STAR)** rubrics.

### 5. 📄 ATS Resume Intelligence & Bulk Sorter (`/resume`)
- Parses uploaded PDF (`pdf-parse`), DOCX (`mammoth`), image, or plain-text resumes and evaluates Contact, Education, Experience, Skills, Projects, and Formatting against target roles.
- Includes batch candidate ranking against a job description via structured AI evaluation and deterministic keyword-overlap scoring.

### 5. 🏢 Campus Recruitment & Company Tracker
- Pre-seeded with 10 top recruiters: **Google, Microsoft, Amazon, Atlassian, Flipkart, Adobe, Goldman Sachs, Deloitte, Infosys, TCS**.
- Tracks CTC packages (LPA), minimum CGPA cutoffs, visit dates, and drive statuses.
- Interactive candidate application pipeline: `Mark Interested` → `Applied` → `Shortlisted` → `Selected`.

### 6. 📊 Student Analytics Dashboard
- Comprehensive KPI cards: tests completed, average percentage, drives tracked, and interview sessions.
- **Recharts** interactive visualizations:
  - Aptitude score trajectory over time (LineChart)
  - Domain competence breakdown across Quant, Verbal, Logical, and Technical (BarChart)
- Milestone activity feed and module quick-launch cards.

### 7. ⚙️ Placement Cell Administration
- Restricted to users with the `ADMIN` role.
- Global metrics: total students, test volume, drive count, and question inventory.
- **Question Bank CRUD**: Add new MCQs with options, difficulty levels, and concept explanations, or delete obsolete questions.
- **Recruiter Drive Management**: Post visiting companies, update job roles and packages, and monitor student applicants.

---

## 🛠️ Architecture & Tech Stack

| Layer | Technology |
|---|---|
| **Framework** | Next.js 16 (App Router) + React 19 + TypeScript |
| **Styling** | Tailwind CSS + Lucide Icons |
| **Database** | SQLite + Prisma ORM (Zero-config, instantly portable) |
| **Authentication** | NextAuth.js (Credentials Provider, JWT Session Strategy, BCrypt hashing) |
| **AI Engine** | Google Gemini Generative AI (`@google/generative-ai`) |
| **Charts** | Recharts (Responsive Line & Bar Charts) |

---

## 🚀 Getting Started

### 1. Prerequisites
- Node.js >= 18.x
- npm or pnpm

### 2. Installation
```bash
cd placement-portal
npm install --legacy-peer-deps
```

### 3. Environment Setup
Review the `.env` file (already pre-configured for local development):
```env
DATABASE_URL="file:./dev.db"
NEXTAUTH_SECRET="dev-secret-key-placement-portal-2024"
NEXTAUTH_URL="http://localhost:3000"

# Optional: Add your Gemini API key for live dynamic AI generations
# (Fallback responses are provided automatically if left blank)
GEMINI_API_KEY=""
```

### 4. Database Setup & Seeding
Push the schema to SQLite and populate 120 questions, 10 companies, and demo users:
```bash
npx prisma db push
node prisma/seed.js
```

### 5. Guardrail Evaluation Suite
Verify the Copilot's CS & AI domain guardrails against tricky edge-case prompts:
```bash
npm run eval:guardrails
```

### 5. Run the Application
```bash
# Start in Development mode:
npm run dev

# Or run the optimized Production build:
npm run build
npm start
```
Open **[http://localhost:3000](http://localhost:3000)** in your browser.

---

## 🔑 Pre-Seeded Accounts for Testing

| Role | Email | Password | Access Details |
|---|---|---|---|
| **Student** | `shiva@student.com` | `student123` | Pre-populated profile (9.52 CGPA, CSE), test attempts & applications |
| **Student (Demo)** | `demo@student.com` | `student123` | Alternate student account |
| **Placement Admin** | `admin@placeprep.ai` | `admin123` | Full access to Admin Panel, Question CRUD & Company CRUD |

---

## 📁 Repository Directory Structure

```
placement-portal/
├── prisma/
│   ├── schema.prisma            # Prisma schema (User, StudentProfile, Question, TestAttempt, Company, etc.)
│   └── seed.ts                  # Seed script with 120 curated MCQs, 10 companies, admin & student accounts
├── src/
│   ├── app/
│   │   ├── (auth)/
│   │   │   ├── login/page.tsx   # Login page
│   │   │   └── signup/page.tsx  # Registration page
│   │   ├── (dashboard)/
│   │   │   ├── layout.tsx       # Sidebar navigation layout with role checks
│   │   │   ├── dashboard/       # Student performance analytics & charts
│   │   │   ├── career/          # AI Career Recommendation module
│   │   │   ├── tests/           # Aptitude test hub & timed test runner
│   │   │   │   ├── [category]/  # Category test taking view
│   │   │   │   └── result/[id]/ # Test result breakdown & explanations
│   │   │   ├── interview/       # AI Mock Interview simulator
│   │   │   ├── resume/          # AI Resume Analyzer & ATS scorer
│   │   │   ├── companies/       # Campus Recruitment drive tracker
│   │   │   ├── profile/         # Student placement profile management
│   │   │   └── admin/           # Admin Dashboard, Question Bank & Company listings
│   │   ├── api/                 # 15 App Router REST API endpoints
│   │   ├── globals.css          # Styling & design system
│   │   ├── layout.tsx           # Root Next.js layout & SessionProvider
│   │   └── page.tsx             # PlacePrep AI landing page
│   ├── components/
│   │   ├── navbar.tsx           # Global responsive navigation bar
│   │   └── providers.tsx        # NextAuth SessionProvider wrapper
│   ├── lib/
│   │   ├── prisma.ts            # Prisma client singleton
│   │   ├── auth.ts              # NextAuth configuration
│   │   ├── gemini.ts            # Google Gemini AI helper with fallbacks
│   │   └── utils.ts             # Tailwind class merge helper
│   ├── middleware.ts            # Route protection middleware
│   └── types/
└── package.json
```
