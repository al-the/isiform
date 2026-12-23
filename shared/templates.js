import {
  createBlock,
  createUuid,
  createShortId,
  normalizeBlockStream,
  reconcileQuestions,
} from './engine.js';

export const DEFAULT_FORM_SETTINGS = Object.freeze({
  language: 'en',
  submitButtonLabel: 'Submit',
  accentColor: '#111111',
  redirectOnCompletion: '',
  uniqueSubmissionKey: '',
  submissionLimit: 0,
  closeDate: '',
  closeMessage: 'This form is currently closed to new responses.',
  // FormSG high-trust capabilities
  e2eeEnabled: false,
  e2eePublicKey: '',
  enableReceipt: true,
  enableStatusTracker: true,
  allowPrefillLock: true,
});

export function createStarterShowcaseTemplate() {
  const nameGroup = createUuid();
  const emailGroup = createUuid();
  const roleGroup = createUuid();
  const needCustomContractGroup = createUuid();
  const companyTitleUuid = createUuid();
  const companyGroup = createUuid();
  const teamTableGroup = createUuid();
  const calcPriceUuid = createUuid();
  const hiddenSourceUuid = createUuid();
  const colListId = createUuid();
  const colLeftId = createUuid();
  const colRightId = createUuid();

  const blocks = normalizeBlockStream([
    createBlock('FORM_TITLE', 'TEXT', {
      text: 'Design Partner Onboarding',
      mentions: [],
    }),
    createBlock('TEXT', 'TEXT', {
      text: 'A minimalist form built like a document. Click any text to edit, or type "/" on a new line to add questions, tables, logic, or page breaks.',
      mentions: [],
    }),
    createBlock('HIDDEN_FIELDS', 'HIDDEN_FIELDS', {
      fields: [{ uuid: hiddenSourceUuid, name: 'utm_source', defaultValue: 'direct' }],
    }),
    createBlock('CALCULATED_FIELDS', 'CALCULATED_FIELDS', {
      fields: [{ uuid: calcPriceUuid, name: 'monthly_estimate', type: 'NUMBER', initialValue: 29 }],
    }),

    // Side-by-side 2-column layout (renders side-by-side right inside the editor!)
    createBlock('TITLE', 'QUESTION', {
      text: 'Full name',
      columnListUuid: colListId,
      columnUuid: colLeftId,
      columnRatio: 50,
    }),
    createBlock(
      'INPUT_TEXT',
      'INPUT_TEXT',
      {
        placeholder: 'Ada Lovelace',
        isRequired: true,
        columnListUuid: colListId,
        columnUuid: colLeftId,
        columnRatio: 50,
      },
      { groupUuid: nameGroup }
    ),
    createBlock('TITLE', 'QUESTION', {
      text: 'Work email',
      columnListUuid: colListId,
      columnUuid: colRightId,
      columnRatio: 50,
    }),
    createBlock(
      'INPUT_EMAIL',
      'INPUT_EMAIL',
      {
        placeholder: 'ada@company.com',
        isRequired: true,
        columnListUuid: colListId,
        columnUuid: colRightId,
        columnRatio: 50,
      },
      { groupUuid: emailGroup }
    ),

    createBlock('TITLE', 'QUESTION', {
      text: 'Workspace plan',
    }),
    createBlock(
      'MULTIPLE_CHOICE_OPTION',
      'MULTIPLE_CHOICE_OPTION',
      { text: 'Starter ($29/mo)', isRequired: true },
      { groupUuid: roleGroup }
    ),
    createBlock(
      'MULTIPLE_CHOICE_OPTION',
      'MULTIPLE_CHOICE_OPTION',
      { text: 'Team ($99/mo)', isRequired: true },
      { groupUuid: roleGroup }
    ),
    createBlock(
      'MULTIPLE_CHOICE_OPTION',
      'MULTIPLE_CHOICE_OPTION',
      { text: 'Enterprise ($249/mo)', isRequired: true },
      { groupUuid: roleGroup }
    ),

    // FormSG Yes / No Binary Toggle
    createBlock('TITLE', 'QUESTION', {
      text: 'Do you require a security & compliance addendum?',
    }),
    createBlock(
      'YES_NO',
      'YES_NO',
      { yesLabel: 'Yes', noLabel: 'No', isRequired: true },
      { groupUuid: needCustomContractGroup }
    ),

    // Conditionally revealed Organization field
    createBlock(
      'TITLE',
      'QUESTION',
      { text: 'Legal organization name', isHidden: true },
      { uuid: companyTitleUuid }
    ),
    createBlock(
      'INPUT_TEXT',
      'INPUT_TEXT',
      { placeholder: 'Analytical Engines Pte. Ltd.', isRequired: false, isHidden: true },
      { groupUuid: companyGroup }
    ),

    createBlock('CONDITIONAL_LOGIC', 'CONDITIONAL_LOGIC', {
      logicalOperator: 'OR',
      conditions: [
        {
          id: createUuid(),
          kind: 'SINGLE',
          fieldUuid: needCustomContractGroup,
          operator: 'IS',
          valueType: 'LITERAL',
          value: 'Yes',
        },
        {
          id: createUuid(),
          kind: 'SINGLE',
          fieldUuid: roleGroup,
          operator: 'CONTAINS',
          valueType: 'LITERAL',
          value: 'Enterprise',
        },
      ],
      actions: [
        { id: createUuid(), type: 'SHOW_BLOCKS', showBlocks: [companyGroup] },
        { id: createUuid(), type: 'REQUIRE_ANSWER', requireAnswer: companyGroup },
      ],
    }),
    createBlock('CONDITIONAL_LOGIC', 'CONDITIONAL_LOGIC', {
      logicalOperator: 'AND',
      conditions: [
        {
          id: createUuid(),
          kind: 'SINGLE',
          fieldUuid: roleGroup,
          operator: 'CONTAINS',
          valueType: 'LITERAL',
          value: 'Team',
        },
      ],
      actions: [
        {
          id: createUuid(),
          type: 'CALCULATE',
          field: calcPriceUuid,
          operator: 'ASSIGNMENT',
          valueType: 'LITERAL',
          value: 99,
        },
      ],
    }),
    createBlock('CONDITIONAL_LOGIC', 'CONDITIONAL_LOGIC', {
      logicalOperator: 'AND',
      conditions: [
        {
          id: createUuid(),
          kind: 'SINGLE',
          fieldUuid: roleGroup,
          operator: 'CONTAINS',
          valueType: 'LITERAL',
          value: 'Enterprise',
        },
      ],
      actions: [
        {
          id: createUuid(),
          type: 'CALCULATE',
          field: calcPriceUuid,
          operator: 'ASSIGNMENT',
          valueType: 'LITERAL',
          value: 249,
        },
      ],
    }),

    createBlock('PAGE_BREAK', 'PAGE_BREAK', {
      isThankYouPage: false,
      button: { label: 'Next' },
    }),

    createBlock('HEADING_2', 'TEXT', {
      text: 'Team members for {{@Full name|your workspace}}',
      mentions: [],
    }),
    createBlock('TEXT', 'TEXT', {
      text: 'Estimated plan rate: ${{@monthly_estimate|29}}/mo. Add initial collaborators below.',
      mentions: [],
    }),

    // FormSG Repeatable Table Block
    createBlock('TITLE', 'QUESTION', {
      text: 'Initial workspace members',
    }),
    createBlock(
      'REPEATABLE_TABLE',
      'REPEATABLE_TABLE',
      {
        columns: [
          { id: createShortId(5), label: 'Member name', placeholder: 'Name' },
          { id: createShortId(5), label: 'Email', placeholder: 'Email' },
          { id: createShortId(5), label: 'Role', placeholder: 'Role' },
        ],
        minRows: 1,
        maxRows: 8,
        allowAddRows: true,
        isRequired: false,
      },
      { groupUuid: teamTableGroup }
    ),

    createBlock('PAGE_BREAK', 'PAGE_BREAK', {
      isThankYouPage: true,
      button: { label: 'Submit' },
    }),
    createBlock('HEADING_1', 'TEXT', {
      text: 'Thanks, {{@Full name|friend}}.',
      mentions: [],
    }),
    createBlock('TEXT', 'TEXT', {
      text: 'We sent a copy to {{@Work email|your email}} on {{@today}}. Keep your receipt reference ID below to track status.',
      mentions: [],
    }),
  ]);

  return {
    title: 'Design Partner Onboarding',
    blocks,
    questions: reconcileQuestions(blocks),
    settings: { ...DEFAULT_FORM_SETTINGS },
  };
}

export const TEMPLATE_GALLERY = [
  {
    id: 'blank-canvas',
    name: 'Blank form',
    category: 'Minimal',
    summary: 'Start from an empty white page — just type like a document or press / for blocks.',
    build: () => {
      const blocks = normalizeBlockStream([
        createBlock('FORM_TITLE', 'TEXT', { text: '' }),
        createBlock('TEXT', 'TEXT', { text: '' }),
      ]);
      return {
        title: 'Untitled',
        blocks,
        questions: reconcileQuestions(blocks),
        settings: { ...DEFAULT_FORM_SETTINGS },
      };
    },
  },
  {
    id: 'design-partner',
    name: 'Design Partner Onboarding',
    category: 'Product & SaaS',
    summary: '2-column fields, Yes/No compliance toggle, Repeatable Table roster, @ piping & live pricing.',
    build: createStarterShowcaseTemplate,
  },
  {
    id: 'grant-claim',
    name: 'Itemised Grant & Expense Claim',
    category: 'FormSG Workflow',
    summary: 'Repeatable line-item expense table, Yes/No declaration, digital signature, and status receipt.',
    build: () => {
      const applicantGroup = createUuid();
      const deptGroup = createUuid();
      const tableGroup = createUuid();
      const declareGroup = createUuid();
      const sigGroup = createUuid();
      const blocks = normalizeBlockStream([
        createBlock('FORM_TITLE', 'TEXT', { text: 'Expense & Grant Claim' }),
        createBlock('TEXT', 'TEXT', { text: 'Submit itemised receipts for review and track approval status online.' }),
        createBlock('TITLE', 'QUESTION', { text: 'Applicant name' }),
        createBlock('INPUT_TEXT', 'INPUT_TEXT', { placeholder: 'Tan Ah Kow', isRequired: true }, { groupUuid: applicantGroup }),
        createBlock('TITLE', 'QUESTION', { text: 'Department / Agency code' }),
        createBlock('INPUT_TEXT', 'INPUT_TEXT', { placeholder: 'OGP-FIN-01', isRequired: true }, { groupUuid: deptGroup }),
        createBlock('TITLE', 'QUESTION', { text: 'Itemised claim lines' }),
        createBlock(
          'REPEATABLE_TABLE',
          'REPEATABLE_TABLE',
          {
            columns: [
              { id: createShortId(5), label: 'Date', placeholder: '2026-12-22' },
              { id: createShortId(5), label: 'Description', placeholder: 'Cloud hosting invoice' },
              { id: createShortId(5), label: 'Amount (USD)', placeholder: '120.00' },
            ],
            minRows: 1,
            maxRows: 15,
            allowAddRows: true,
            isRequired: true,
          },
          { groupUuid: tableGroup }
        ),
        createBlock('TITLE', 'QUESTION', { text: 'I declare all submitted items are accurate and incurred for official duties' }),
        createBlock('YES_NO', 'YES_NO', { yesLabel: 'Yes', noLabel: 'No', isRequired: true }, { groupUuid: declareGroup }),
        createBlock('TITLE', 'QUESTION', { text: 'Applicant signature' }),
        createBlock('SIGNATURE', 'SIGNATURE', { placeholder: 'Type full legal name', isRequired: true }, { groupUuid: sigGroup }),
        createBlock('PAGE_BREAK', 'PAGE_BREAK', { isThankYouPage: true, button: { label: 'Submit claim' } }),
        createBlock('HEADING_1', 'TEXT', { text: 'Claim submitted' }),
        createBlock('TEXT', 'TEXT', { text: 'Save your official receipt and status tracking link below.' }),
      ]);
      return {
        title: 'Expense & Grant Claim',
        blocks,
        questions: reconcileQuestions(blocks),
        settings: { ...DEFAULT_FORM_SETTINGS },
      };
    },
  },
  {
    id: 'customer-pulse',
    name: 'Product NPS & Priority Survey',
    category: 'Feedback',
    summary: '1–10 linear scale with conditional follow-up question and priority ranking.',
    build: () => {
      const npsGroup = createUuid();
      const rankGroup = createUuid();
      const whyGroup = createUuid();
      const blocks = normalizeBlockStream([
        createBlock('FORM_TITLE', 'TEXT', { text: 'Quarterly Product Pulse' }),
        createBlock('TITLE', 'QUESTION', { text: 'How likely are you to recommend us to a friend or colleague?' }),
        createBlock(
          'LINEAR_SCALE',
          'LINEAR_SCALE',
          { min: 1, max: 10, minLabel: 'Not likely', maxLabel: 'Very likely', isRequired: true },
          { groupUuid: npsGroup }
        ),
        createBlock('TITLE', 'QUESTION', { text: 'What is the main thing we could improve?', isHidden: true }),
        createBlock('TEXTAREA', 'TEXTAREA', { placeholder: 'Your honest thoughts...', rows: 3, isHidden: true, isRequired: false }, { groupUuid: whyGroup }),
        createBlock('CONDITIONAL_LOGIC', 'CONDITIONAL_LOGIC', {
          logicalOperator: 'AND',
          conditions: [{ id: createUuid(), kind: 'SINGLE', fieldUuid: npsGroup, operator: 'LESS_OR_EQUAL_THAN', valueType: 'LITERAL', value: 7 }],
          actions: [
            { id: createUuid(), type: 'SHOW_BLOCKS', showBlocks: [whyGroup] },
            { id: createUuid(), type: 'REQUIRE_ANSWER', requireAnswer: whyGroup },
          ],
        }),
        createBlock('TITLE', 'QUESTION', { text: 'Rank what matters most to your workflow' }),
        createBlock('RANKING_OPTION', 'RANKING_OPTION', { text: 'Minimalist document editing', isRequired: true }, { groupUuid: rankGroup }),
        createBlock('RANKING_OPTION', 'RANKING_OPTION', { text: 'End-to-end encrypted responses', isRequired: true }, { groupUuid: rankGroup }),
        createBlock('RANKING_OPTION', 'RANKING_OPTION', { text: 'Repeatable tables & webhooks', isRequired: true }, { groupUuid: rankGroup }),
      ]);
      return {
        title: 'Quarterly Product Pulse',
        blocks,
        questions: reconcileQuestions(blocks),
        settings: { ...DEFAULT_FORM_SETTINGS },
      };
    },
  },
];
