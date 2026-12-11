// Catalog seed data: departments → streams (degrees) → courses by semester.
//
// This is a starting roadmap modelled on FAST-NUCES programmes. Course codes and
// semester placement vary between campuses and batches, so edit this file to match
// the official roadmap you follow. Seeding is idempotent: new entries are added on
// the next server start, existing ones are updated in place.

// code: [title, credit hours]
export const COURSES = {
  // ── Computing: shared core ──────────────────────────────────────────────
  CS1002: ['Programming Fundamentals', 3],
  CL1002: ['Programming Fundamentals Lab', 1],
  CL1000: ['Introduction to Information and Communication Technology', 1],
  MT1003: ['Calculus and Analytical Geometry', 3],
  NS1001: ['Applied Physics', 3],
  SS1012: ['Functional English', 2],
  SS1007: ['Islamic Studies / Ethics', 2],
  CS1004: ['Object Oriented Programming', 3],
  CL1004: ['Object Oriented Programming Lab', 1],
  EE1005: ['Digital Logic Design', 3],
  EL1005: ['Digital Logic Design Lab', 1],
  CS1005: ['Discrete Structures', 3],
  MT1008: ['Multivariable Calculus', 3],
  SS1014: ['Expository Writing', 2],
  CS2001: ['Data Structures', 3],
  CL2001: ['Data Structures Lab', 1],
  EE2003: ['Computer Organization and Assembly Language', 3],
  EL2003: ['Computer Organization and Assembly Language Lab', 1],
  MT1004: ['Linear Algebra', 3],
  SE1001: ['Introduction to Software Engineering', 3],
  SS1013: ['Ideology and Constitution of Pakistan', 2],
  CS2005: ['Database Systems', 3],
  CL2005: ['Database Systems Lab', 1],
  CS2006: ['Operating Systems', 3],
  CL2006: ['Operating Systems Lab', 1],
  MT2005: ['Probability and Statistics', 3],
  CS2009: ['Design and Analysis of Algorithms', 3],
  CS3001: ['Computer Networks', 3],
  CL3001: ['Computer Networks Lab', 1],
  SS2007: ['Technical and Business Writing', 3],
  CS4001: ['Professional Practices in IT', 3],
  CS4091: ['Final Year Project I', 2],
  CS4092: ['Final Year Project II', 3],
  MT2006: ['Numerical Computing', 3],

  // ── Computer Science ───────────────────────────────────────────────────
  CS3005: ['Theory of Automata', 3],
  CS3004: ['Software Design and Analysis', 3],
  CS3006: ['Parallel and Distributed Computing', 3],
  CS4031: ['Compiler Construction', 3],
  CS4045: ['Deep Learning for Perception', 3],
  CS4053: ['Mobile Application Development', 3],
  CS4063: ['Cloud Computing', 3],

  // ── Artificial Intelligence (shared by several streams) ────────────────
  AI2002: ['Artificial Intelligence', 3],
  AL2002: ['Artificial Intelligence Lab', 1],
  AI3002: ['Machine Learning', 3],
  AI3001: ['Knowledge Representation and Reasoning', 3],
  AI4001: ['Deep Learning', 3],
  AI3003: ['Computer Vision', 3],
  AI3004: ['Natural Language Processing', 3],
  AI4002: ['Reinforcement Learning', 3],
  AI4003: ['Generative AI', 3],

  // ── Software Engineering ───────────────────────────────────────────────
  SE2001: ['Software Requirements Engineering', 3],
  SE3001: ['Software Design and Architecture', 3],
  SE3002: ['Software Construction and Development', 3],
  SE3003: ['Software Quality Engineering', 3],
  SE3004: ['Web Engineering', 3],
  SE3005: ['Human Computer Interaction', 3],
  SE4001: ['Software Project Management', 3],
  SE4002: ['Software Re-Engineering', 3],
  SE4003: ['DevOps and Software Deployment', 3],

  // ── Data Science ───────────────────────────────────────────────────────
  DS2001: ['Introduction to Data Science', 3],
  DS2002: ['Data Visualization', 3],
  DS3001: ['Data Mining', 3],
  DS3002: ['Data Warehousing and Business Intelligence', 3],
  DS3003: ['Big Data Analytics', 3],
  DS3004: ['Statistical Inference', 3],
  DS4001: ['Time Series Analysis and Forecasting', 3],

  // ── Cyber Security ─────────────────────────────────────────────────────
  CY2001: ['Information Assurance', 3],
  CY2002: ['Information Security', 3],
  CY3001: ['Network Security', 3],
  CY3002: ['Applied Cryptography', 3],
  CY3003: ['Digital Forensics', 3],
  CY3004: ['Secure Software Design', 3],
  CY4001: ['Ethical Hacking and Penetration Testing', 3],
  CY4002: ['Malware Analysis', 3],
  CY4003: ['Cyber Law and Ethics', 2],

  // ── Electrical Engineering ─────────────────────────────────────────────
  EE1001: ['Linear Circuit Analysis', 3],
  EL1001: ['Linear Circuit Analysis Lab', 1],
  EE2001: ['Electronic Devices and Circuits', 3],
  EE2002: ['Signals and Systems', 3],
  EE2004: ['Electromagnetic Theory', 3],
  EE2005: ['Electrical Machines', 3],
  EE3001: ['Control Systems', 3],
  EE3002: ['Communication Systems', 3],
  EE3003: ['Microprocessor Systems and Interfacing', 3],
  EE3004: ['Computer Architecture', 3],
  EE3005: ['Embedded Systems', 3],
  EE3006: ['Digital System Design', 3],
  EE3007: ['Power Systems Analysis', 3],
  EE3008: ['Digital Signal Processing', 3],
  MT2003: ['Differential Equations', 3],

  // ── Management Sciences ────────────────────────────────────────────────
  MG1001: ['Principles of Management', 3],
  AF1001: ['Financial Accounting', 3],
  EC1001: ['Microeconomics', 3],
  EC1002: ['Macroeconomics', 3],
  MT1006: ['Business Mathematics', 3],
  MK2001: ['Principles of Marketing', 3],
  MG2001: ['Organizational Behavior', 3],
  AF2001: ['Corporate Finance', 3],
  AF2002: ['Cost and Management Accounting', 3],
  MG3001: ['Human Resource Management', 3],
  MG3002: ['Strategic Management', 3],
  AF3001: ['Investment Analysis and Portfolio Management', 3],
  AF3002: ['Auditing', 3],
  AF3003: ['Taxation', 3],
  BA2001: ['Business Analytics Fundamentals', 3],
  BA3001: ['Predictive Analytics', 3],
  BA3002: ['Spreadsheet Modelling for Business', 3],
  FT2001: ['Introduction to FinTech', 3],
  FT3001: ['Blockchain and Digital Currencies', 3],
  FT3002: ['Digital Payments and Banking Technology', 3],
};

// Core shared by every Computing stream, by semester.
const COMPUTING_CORE = {
  1: ['CS1002', 'CL1002', 'CL1000', 'MT1003', 'NS1001', 'SS1012', 'SS1007'],
  2: ['CS1004', 'CL1004', 'EE1005', 'EL1005', 'CS1005', 'MT1008', 'SS1014'],
  3: ['CS2001', 'CL2001', 'EE2003', 'EL2003', 'MT1004', 'SE1001', 'SS1013'],
  4: ['CS2005', 'CL2005', 'CS2006', 'CL2006', 'MT2005'],
  5: ['CS2009', 'CS3001', 'CL3001', 'SS2007'],
  6: [],
  7: ['CS4001', 'CS4091'],
  8: ['CS4092'],
};

function withCore(extra) {
  const out = {};
  for (let s = 1; s <= 8; s++) out[s] = [...(COMPUTING_CORE[s] || []), ...(extra[s] || [])];
  return out;
}

export const DEPARTMENTS = [
  {
    slug: 'computing',
    name: 'Computing',
    description: 'Computer Science, Software Engineering, Data Science, AI and Cyber Security.',
    streams: [
      {
        code: 'BSCS',
        name: 'BS Computer Science',
        semesters: withCore({
          4: ['CS3005'],
          5: ['AI2002', 'AL2002'],
          6: ['CS3004', 'CS3006', 'CY2002', 'MT2006'],
          7: ['CS4031', 'CS4045', 'CS4063'],
          8: ['CS4053'],
        }),
      },
      {
        code: 'BSSE',
        name: 'BS Software Engineering',
        semesters: withCore({
          4: ['SE2001'],
          5: ['SE3001', 'SE3002'],
          6: ['SE3003', 'SE3004', 'SE3005', 'AI2002'],
          7: ['SE4001', 'SE4003'],
          8: ['SE4002'],
        }),
      },
      {
        code: 'BSDS',
        name: 'BS Data Science',
        semesters: withCore({
          3: ['DS2001'],
          4: ['DS2002'],
          5: ['AI2002', 'AL2002', 'DS3004'],
          6: ['AI3002', 'DS3001', 'DS3002'],
          7: ['DS3003', 'AI4001'],
          8: ['DS4001'],
        }),
      },
      {
        code: 'BSAI',
        name: 'BS Artificial Intelligence',
        semesters: withCore({
          4: ['AI2002', 'AL2002'],
          5: ['AI3002', 'AI3001'],
          6: ['AI4001', 'AI3003', 'AI3004'],
          7: ['AI4002'],
          8: ['AI4003'],
        }),
      },
      {
        code: 'BSCY',
        name: 'BS Cyber Security',
        semesters: withCore({
          4: ['CY2001'],
          5: ['CY2002', 'CY3002'],
          6: ['CY3001', 'CY3003', 'CY3004'],
          7: ['CY4001', 'CY4002'],
          8: ['CY4003'],
        }),
      },
    ],
  },
  {
    slug: 'electrical-engineering',
    name: 'Electrical Engineering',
    description: 'Electrical and Computer Engineering.',
    streams: [
      {
        code: 'BSEE',
        name: 'BS Electrical Engineering',
        semesters: {
          1: ['CS1002', 'CL1002', 'MT1003', 'NS1001', 'SS1012', 'EE1001', 'EL1001'],
          2: ['EE1005', 'EL1005', 'MT1008', 'SS1014', 'CS1004'],
          3: ['EE2001', 'MT2003', 'MT1004', 'SS1013'],
          4: ['EE2002', 'EE2004', 'EE2005', 'MT2005'],
          5: ['EE3001', 'EE3002', 'EE3003'],
          6: ['EE3007', 'EE3008'],
        },
      },
      {
        code: 'BSCE',
        name: 'BS Computer Engineering',
        semesters: {
          1: ['CS1002', 'CL1002', 'MT1003', 'NS1001', 'SS1012', 'EE1001', 'EL1001'],
          2: ['EE1005', 'EL1005', 'CS1004', 'CL1004', 'MT1008'],
          3: ['CS2001', 'CL2001', 'EE2001', 'EE2003', 'EL2003'],
          4: ['EE2002', 'CS2006', 'MT2005'],
          5: ['EE3003', 'EE3004', 'CS3001'],
          6: ['EE3005', 'EE3006', 'EE3008'],
        },
      },
    ],
  },
  {
    slug: 'management-sciences',
    name: 'Management Sciences',
    description: 'Business Administration, Accounting & Finance, Business Analytics and FinTech.',
    streams: [
      {
        code: 'BBA',
        name: 'Bachelor of Business Administration',
        semesters: {
          1: ['MG1001', 'AF1001', 'EC1001', 'MT1006', 'SS1012'],
          2: ['EC1002', 'MK2001', 'SS1014'],
          3: ['MG2001', 'AF2001', 'MT2005'],
          4: ['MG3001', 'AF2002'],
          5: ['MG3002'],
        },
      },
      {
        code: 'BSAF',
        name: 'BS Accounting and Finance',
        semesters: {
          1: ['AF1001', 'MG1001', 'EC1001', 'MT1006', 'SS1012'],
          2: ['EC1002', 'AF2002', 'SS1014'],
          3: ['AF2001', 'MT2005'],
          4: ['AF3001', 'AF3002'],
          5: ['AF3003'],
        },
      },
      {
        code: 'BSBA',
        name: 'BS Business Analytics',
        semesters: {
          1: ['MG1001', 'MT1006', 'CS1002', 'SS1012'],
          2: ['AF1001', 'EC1001', 'MT2005'],
          3: ['BA2001', 'CS2005'],
          4: ['BA3002', 'MK2001'],
          5: ['BA3001', 'DS2002'],
        },
      },
      {
        code: 'BSFT',
        name: 'BS Financial Technology',
        semesters: {
          1: ['MG1001', 'AF1001', 'CS1002', 'MT1006'],
          2: ['EC1001', 'CS1004', 'MT2005'],
          3: ['FT2001', 'AF2001', 'CS2005'],
          4: ['FT3001', 'FT3002'],
          5: ['AF3001', 'CY2002'],
        },
      },
    ],
  },
];
