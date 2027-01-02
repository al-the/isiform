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
  // High-trust form capabilities
  e2eeEnabled: false,
  e2eePublicKey: '',
  enableReceipt: true,
  autoEmailReceipt: true,
  notifyOwnerByEmail: false,
  enableStatusTracker: true,
  allowPrefillLock: true,
  // Live petition counter bar
  petitionModeEnabled: false,
  petitionGoal: 0,
  petitionLabel: 'signatures',
});

// Retained for engine unit-test coverage of branching, calculations, hidden fields, and repeatable tables.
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
    createBlock('TITLE', 'QUESTION', { text: 'Workspace plan' }),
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
    createBlock('TITLE', 'QUESTION', {
      text: 'Do you require a security & compliance addendum?',
    }),
    createBlock(
      'YES_NO',
      'YES_NO',
      { yesLabel: 'Yes', noLabel: 'No', isRequired: true },
      { groupUuid: needCustomContractGroup }
    ),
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
    createBlock('TITLE', 'QUESTION', { text: 'Initial workspace members' }),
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

export function createVisualTestQuizTemplate() {
  const nameGroup = createUuid();
  const emailGroup = createUuid();
  const q1Group = createUuid();
  const q2Group = createUuid();
  const q3Group = createUuid();
  const scoreUuid = createUuid();
  const colListId = createUuid();
  const colLeftId = createUuid();
  const colRightId = createUuid();

  const blocks = normalizeBlockStream([
    createBlock('FORM_TITLE', 'TEXT', {
      text: 'Visual Science & Design Quiz',
      mentions: [],
    }),
    createBlock('TEXT', 'TEXT', {
      text: 'Examine each embedded figure carefully and select the best answer. Your score is calculated automatically upon submission.',
      mentions: [],
    }),
    createBlock('CALCULATED_FIELDS', 'CALCULATED_FIELDS', {
      fields: [{ uuid: scoreUuid, name: 'quiz_score', type: 'NUMBER', initialValue: 0 }],
    }),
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
        placeholder: 'Alex Rivera',
        isRequired: true,
        columnListUuid: colListId,
        columnUuid: colLeftId,
        columnRatio: 50,
      },
      { groupUuid: nameGroup }
    ),
    createBlock('TITLE', 'QUESTION', {
      text: 'Email address',
      columnListUuid: colListId,
      columnUuid: colRightId,
      columnRatio: 50,
    }),
    createBlock(
      'INPUT_EMAIL',
      'INPUT_EMAIL',
      {
        placeholder: 'alex@school.edu',
        isRequired: true,
        columnListUuid: colListId,
        columnUuid: colRightId,
        columnRatio: 50,
      },
      { groupUuid: emailGroup }
    ),

    createBlock('DIVIDER', 'TEXT', {}),

    createBlock('HEADING_2', 'TEXT', { text: 'Question 1 — Light & Optics', mentions: [] }),
    createBlock('IMAGE', 'TEXT', {
      url: '/images/quiz_prism_optics_1798018515107.jpg',
      alt: 'White light passing through a triangular glass prism into a rainbow spectrum',
      caption: 'Figure 1 — White light passing through a triangular optical glass prism.',
    }),
    createBlock('TITLE', 'QUESTION', {
      text: 'Which optical phenomenon is demonstrated in Figure 1?',
    }),
    createBlock(
      'MULTIPLE_CHOICE_OPTION',
      'MULTIPLE_CHOICE_OPTION',
      { text: 'Dispersion', isRequired: true },
      { groupUuid: q1Group }
    ),
    createBlock(
      'MULTIPLE_CHOICE_OPTION',
      'MULTIPLE_CHOICE_OPTION',
      { text: 'Diffraction', isRequired: true },
      { groupUuid: q1Group }
    ),
    createBlock(
      'MULTIPLE_CHOICE_OPTION',
      'MULTIPLE_CHOICE_OPTION',
      { text: 'Polarization', isRequired: true },
      { groupUuid: q1Group }
    ),
    createBlock(
      'MULTIPLE_CHOICE_OPTION',
      'MULTIPLE_CHOICE_OPTION',
      { text: 'Total internal reflection', isRequired: true },
      { groupUuid: q1Group }
    ),

    createBlock('PAGE_BREAK', 'PAGE_BREAK', {
      isThankYouPage: false,
      button: { label: 'Next question' },
    }),

    createBlock('HEADING_2', 'TEXT', { text: 'Question 2 — Structural Engineering', mentions: [] }),
    createBlock('IMAGE', 'TEXT', {
      url: '/images/quiz_geodesic_dome_1798018518303.jpg',
      alt: 'Sunlit glass and steel geodesic dome pavilion made of interlocking triangles',
      caption: 'Figure 2 — A spherical shell constructed from a network of interlocking triangles.',
    }),
    createBlock('TITLE', 'QUESTION', {
      text: 'Identify the architectural structure shown in Figure 2.',
    }),
    createBlock(
      'MULTIPLE_CHOICE_OPTION',
      'MULTIPLE_CHOICE_OPTION',
      { text: 'Geodesic dome', isRequired: true },
      { groupUuid: q2Group }
    ),
    createBlock(
      'MULTIPLE_CHOICE_OPTION',
      'MULTIPLE_CHOICE_OPTION',
      { text: 'Flying buttress', isRequired: true },
      { groupUuid: q2Group }
    ),
    createBlock(
      'MULTIPLE_CHOICE_OPTION',
      'MULTIPLE_CHOICE_OPTION',
      { text: 'Cantilever arch', isRequired: true },
      { groupUuid: q2Group }
    ),
    createBlock(
      'MULTIPLE_CHOICE_OPTION',
      'MULTIPLE_CHOICE_OPTION',
      { text: 'Barrel vault', isRequired: true },
      { groupUuid: q2Group }
    ),

    createBlock('TITLE', 'QUESTION', {
      text: 'Question 3 — Which visible light color bends the most when refracting through glass?',
    }),
    createBlock(
      'MULTIPLE_CHOICE_OPTION',
      'MULTIPLE_CHOICE_OPTION',
      { text: 'Violet', isRequired: true },
      { groupUuid: q3Group }
    ),
    createBlock(
      'MULTIPLE_CHOICE_OPTION',
      'MULTIPLE_CHOICE_OPTION',
      { text: 'Red', isRequired: true },
      { groupUuid: q3Group }
    ),
    createBlock(
      'MULTIPLE_CHOICE_OPTION',
      'MULTIPLE_CHOICE_OPTION',
      { text: 'Green', isRequired: true },
      { groupUuid: q3Group }
    ),
    createBlock(
      'MULTIPLE_CHOICE_OPTION',
      'MULTIPLE_CHOICE_OPTION',
      { text: 'Yellow', isRequired: true },
      { groupUuid: q3Group }
    ),

    // Auto-scoring rules (+1 per correct answer)
    createBlock('CONDITIONAL_LOGIC', 'CONDITIONAL_LOGIC', {
      logicalOperator: 'AND',
      conditions: [
        {
          id: createUuid(),
          kind: 'SINGLE',
          fieldUuid: q1Group,
          operator: 'IS',
          valueType: 'LITERAL',
          value: 'Dispersion',
        },
      ],
      actions: [
        {
          id: createUuid(),
          type: 'CALCULATE',
          field: scoreUuid,
          operator: 'ADDITION',
          valueType: 'LITERAL',
          value: 1,
        },
      ],
    }),
    createBlock('CONDITIONAL_LOGIC', 'CONDITIONAL_LOGIC', {
      logicalOperator: 'AND',
      conditions: [
        {
          id: createUuid(),
          kind: 'SINGLE',
          fieldUuid: q2Group,
          operator: 'IS',
          valueType: 'LITERAL',
          value: 'Geodesic dome',
        },
      ],
      actions: [
        {
          id: createUuid(),
          type: 'CALCULATE',
          field: scoreUuid,
          operator: 'ADDITION',
          valueType: 'LITERAL',
          value: 1,
        },
      ],
    }),
    createBlock('CONDITIONAL_LOGIC', 'CONDITIONAL_LOGIC', {
      logicalOperator: 'AND',
      conditions: [
        {
          id: createUuid(),
          kind: 'SINGLE',
          fieldUuid: q3Group,
          operator: 'IS',
          valueType: 'LITERAL',
          value: 'Violet',
        },
      ],
      actions: [
        {
          id: createUuid(),
          type: 'CALCULATE',
          field: scoreUuid,
          operator: 'ADDITION',
          valueType: 'LITERAL',
          value: 1,
        },
      ],
    }),

    createBlock('PAGE_BREAK', 'PAGE_BREAK', {
      isThankYouPage: true,
      button: { label: 'Submit quiz' },
    }),
    createBlock('HEADING_1', 'TEXT', {
      text: 'Quiz complete, {{@Full name|participant}}!',
      mentions: [],
    }),
    createBlock('TEXT', 'TEXT', {
      text: 'Your score: {{@quiz_score|0}} / 3. Thank you for completing the quiz!',
      mentions: [],
    }),
  ]);

  return {
    title: 'Visual Science & Design Quiz',
    blocks,
    questions: reconcileQuestions(blocks),
    settings: { ...DEFAULT_FORM_SETTINGS, submitButtonLabel: 'Submit quiz' },
  };
}

export function createSatisfactionSurveyTemplate() {
  const ratingGroup = createUuid();
  const npsGroup = createUuid();
  const highlightsGroup = createUuid();
  const improveGroup = createUuid();
  const emailGroup = createUuid();

  const blocks = normalizeBlockStream([
    createBlock('FORM_TITLE', 'TEXT', {
      text: 'Customer Satisfaction Survey',
      mentions: [],
    }),
    createBlock('TEXT', 'TEXT', {
      text: 'Takes less than a minute. Your honest feedback helps us improve every detail.',
      mentions: [],
    }),
    createBlock('TITLE', 'QUESTION', {
      text: 'Overall, how satisfied are you with your experience?',
    }),
    createBlock(
      'RATING',
      'RATING',
      { maxStars: 5, isRequired: true },
      { groupUuid: ratingGroup }
    ),
    createBlock('TITLE', 'QUESTION', {
      text: 'How likely are you to recommend us to a friend or colleague?',
    }),
    createBlock(
      'LINEAR_SCALE',
      'LINEAR_SCALE',
      { min: 1, max: 10, minLabel: 'Not likely', maxLabel: 'Very likely', isRequired: true },
      { groupUuid: npsGroup }
    ),
    createBlock('TITLE', 'QUESTION', {
      text: 'What stood out most to you?',
    }),
    createBlock('CHECKBOX', 'CHECKBOX', { text: 'Ease of use', isRequired: false }, { groupUuid: highlightsGroup }),
    createBlock('CHECKBOX', 'CHECKBOX', { text: 'Speed & reliability', isRequired: false }, { groupUuid: highlightsGroup }),
    createBlock('CHECKBOX', 'CHECKBOX', { text: 'Design & clarity', isRequired: false }, { groupUuid: highlightsGroup }),
    createBlock('CHECKBOX', 'CHECKBOX', { text: 'Helpful support', isRequired: false }, { groupUuid: highlightsGroup }),

    createBlock('TITLE', 'QUESTION', {
      text: 'What could we have done better?',
      isHidden: true,
    }),
    createBlock(
      'TEXTAREA',
      'TEXTAREA',
      {
        placeholder: 'Tell us what fell short so we can fix it...',
        rows: 3,
        isHidden: true,
        isRequired: false,
      },
      { groupUuid: improveGroup }
    ),
    createBlock('CONDITIONAL_LOGIC', 'CONDITIONAL_LOGIC', {
      logicalOperator: 'OR',
      conditions: [
        {
          id: createUuid(),
          kind: 'SINGLE',
          fieldUuid: ratingGroup,
          operator: 'LESS_OR_EQUAL_THAN',
          valueType: 'LITERAL',
          value: 3,
        },
        {
          id: createUuid(),
          kind: 'SINGLE',
          fieldUuid: npsGroup,
          operator: 'LESS_OR_EQUAL_THAN',
          valueType: 'LITERAL',
          value: 6,
        },
      ],
      actions: [
        { id: createUuid(), type: 'SHOW_BLOCKS', showBlocks: [improveGroup] },
        { id: createUuid(), type: 'REQUIRE_ANSWER', requireAnswer: improveGroup },
      ],
    }),
    createBlock('TITLE', 'QUESTION', {
      text: 'Email address (optional, if you would like a follow-up)',
    }),
    createBlock(
      'INPUT_EMAIL',
      'INPUT_EMAIL',
      { placeholder: 'you@example.com', isRequired: false },
      { groupUuid: emailGroup }
    ),
    createBlock('PAGE_BREAK', 'PAGE_BREAK', {
      isThankYouPage: true,
      button: { label: 'Send feedback' },
    }),
    createBlock('HEADING_1', 'TEXT', { text: 'Thank you for your feedback.', mentions: [] }),
    createBlock('TEXT', 'TEXT', {
      text: 'Every response is read by our team and helps shape what we build next.',
      mentions: [],
    }),
  ]);

  return {
    title: 'Customer Satisfaction Survey',
    blocks,
    questions: reconcileQuestions(blocks),
    settings: { ...DEFAULT_FORM_SETTINGS, submitButtonLabel: 'Send feedback' },
  };
}

export function createEventRsvpTemplate() {
  const nameGroup = createUuid();
  const emailGroup = createUuid();
  const attendGroup = createUuid();
  const guestsGroup = createUuid();
  const dietGroup = createUuid();
  const notesGroup = createUuid();
  const colListId = createUuid();
  const colLeftId = createUuid();
  const colRightId = createUuid();

  const blocks = normalizeBlockStream([
    createBlock('FORM_TITLE', 'TEXT', {
      text: 'Event RSVP',
      mentions: [],
    }),
    createBlock('TEXT', 'TEXT', {
      text: 'We would love to have you join us. Please let us know if you can make it so we can prepare your seat.',
      mentions: [],
    }),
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
        placeholder: 'Alex Rivera',
        isRequired: true,
        columnListUuid: colListId,
        columnUuid: colLeftId,
        columnRatio: 50,
      },
      { groupUuid: nameGroup }
    ),
    createBlock('TITLE', 'QUESTION', {
      text: 'Email address',
      columnListUuid: colListId,
      columnUuid: colRightId,
      columnRatio: 50,
    }),
    createBlock(
      'INPUT_EMAIL',
      'INPUT_EMAIL',
      {
        placeholder: 'alex@studio.co',
        isRequired: true,
        columnListUuid: colListId,
        columnUuid: colRightId,
        columnRatio: 50,
      },
      { groupUuid: emailGroup }
    ),
    createBlock('TITLE', 'QUESTION', {
      text: 'Will you be attending?',
    }),
    createBlock(
      'YES_NO',
      'YES_NO',
      { yesLabel: 'Yes, I will be there', noLabel: 'Sorry, cannot make it', isRequired: true },
      { groupUuid: attendGroup }
    ),
    createBlock('TITLE', 'QUESTION', {
      text: 'How many guests are in your party (including yourself)?',
      isHidden: true,
    }),
    createBlock(
      'INPUT_NUMBER',
      'INPUT_NUMBER',
      { placeholder: '1', isHidden: true, isRequired: false },
      { groupUuid: guestsGroup }
    ),
    createBlock('TITLE', 'QUESTION', {
      text: 'Dietary preferences',
      isHidden: true,
    }),
    createBlock('CHECKBOX', 'CHECKBOX', { text: 'No restrictions', isHidden: true, isRequired: false }, { groupUuid: dietGroup }),
    createBlock('CHECKBOX', 'CHECKBOX', { text: 'Halal', isHidden: true, isRequired: false }, { groupUuid: dietGroup }),
    createBlock('CHECKBOX', 'CHECKBOX', { text: 'Vegetarian', isHidden: true, isRequired: false }, { groupUuid: dietGroup }),
    createBlock('CHECKBOX', 'CHECKBOX', { text: 'Vegan', isHidden: true, isRequired: false }, { groupUuid: dietGroup }),
    createBlock('CHECKBOX', 'CHECKBOX', { text: 'Gluten-free', isHidden: true, isRequired: false }, { groupUuid: dietGroup }),
    createBlock('TITLE', 'QUESTION', {
      text: 'Anything else we should know?',
      isHidden: true,
    }),
    createBlock(
      'TEXTAREA',
      'TEXTAREA',
      { placeholder: 'Accessibility needs, allergies, or a note for the host...', rows: 3, isHidden: true, isRequired: false },
      { groupUuid: notesGroup }
    ),
    createBlock('CONDITIONAL_LOGIC', 'CONDITIONAL_LOGIC', {
      logicalOperator: 'AND',
      conditions: [
        {
          id: createUuid(),
          kind: 'SINGLE',
          fieldUuid: attendGroup,
          operator: 'IS',
          valueType: 'LITERAL',
          value: 'Yes, I will be there',
        },
      ],
      actions: [
        { id: createUuid(), type: 'SHOW_BLOCKS', showBlocks: [guestsGroup, dietGroup, notesGroup] },
        { id: createUuid(), type: 'REQUIRE_ANSWER', requireAnswer: guestsGroup },
      ],
    }),
    createBlock('PAGE_BREAK', 'PAGE_BREAK', {
      isThankYouPage: true,
      button: { label: 'Confirm RSVP' },
    }),
    createBlock('HEADING_1', 'TEXT', {
      text: 'Response recorded, {{@Full name|guest}}.',
      mentions: [],
    }),
    createBlock('TEXT', 'TEXT', {
      text: 'We have saved your RSVP under {{@Email address|your email}}. See you soon!',
      mentions: [],
    }),
  ]);

  return {
    title: 'Event RSVP',
    blocks,
    questions: reconcileQuestions(blocks),
    settings: { ...DEFAULT_FORM_SETTINGS, submitButtonLabel: 'Confirm RSVP' },
  };
}

export function createContactUsTemplate() {
  const nameGroup = createUuid();
  const emailGroup = createUuid();
  const topicGroup = createUuid();
  const messageGroup = createUuid();
  const colListId = createUuid();
  const colLeftId = createUuid();
  const colRightId = createUuid();

  const blocks = normalizeBlockStream([
    createBlock('FORM_TITLE', 'TEXT', { text: 'Contact Us', mentions: [] }),
    createBlock('TEXT', 'TEXT', {
      text: 'Have a question or want to work together? Drop us a note and we will get back within one business day.',
      mentions: [],
    }),
    createBlock('TITLE', 'QUESTION', {
      text: 'Your name',
      columnListUuid: colListId,
      columnUuid: colLeftId,
      columnRatio: 50,
    }),
    createBlock(
      'INPUT_TEXT',
      'INPUT_TEXT',
      { placeholder: 'Jordan Lee', isRequired: true, columnListUuid: colListId, columnUuid: colLeftId, columnRatio: 50 },
      { groupUuid: nameGroup }
    ),
    createBlock('TITLE', 'QUESTION', {
      text: 'Email address',
      columnListUuid: colListId,
      columnUuid: colRightId,
      columnRatio: 50,
    }),
    createBlock(
      'INPUT_EMAIL',
      'INPUT_EMAIL',
      { placeholder: 'jordan@example.com', isRequired: true, columnListUuid: colListId, columnUuid: colRightId, columnRatio: 50 },
      { groupUuid: emailGroup }
    ),
    createBlock('TITLE', 'QUESTION', { text: 'Topic' }),
    createBlock('DROPDOWN_OPTION', 'DROPDOWN_OPTION', { text: 'General inquiry', isRequired: true }, { groupUuid: topicGroup }),
    createBlock('DROPDOWN_OPTION', 'DROPDOWN_OPTION', { text: 'Support & troubleshooting', isRequired: true }, { groupUuid: topicGroup }),
    createBlock('DROPDOWN_OPTION', 'DROPDOWN_OPTION', { text: 'Partnerships', isRequired: true }, { groupUuid: topicGroup }),
    createBlock('DROPDOWN_OPTION', 'DROPDOWN_OPTION', { text: 'Press & media', isRequired: true }, { groupUuid: topicGroup }),
    createBlock('TITLE', 'QUESTION', { text: 'How can we help?' }),
    createBlock(
      'TEXTAREA',
      'TEXTAREA',
      { placeholder: 'Write your message here...', rows: 4, isRequired: true },
      { groupUuid: messageGroup }
    ),
    createBlock('PAGE_BREAK', 'PAGE_BREAK', {
      isThankYouPage: true,
      button: { label: 'Send message' },
    }),
    createBlock('HEADING_1', 'TEXT', { text: 'Message received, {{@Your name|friend}}.', mentions: [] }),
    createBlock('TEXT', 'TEXT', {
      text: 'We will reply to {{@Email address|your inbox}} shortly.',
      mentions: [],
    }),
  ]);

  return {
    title: 'Contact Us',
    blocks,
    questions: reconcileQuestions(blocks),
    settings: { ...DEFAULT_FORM_SETTINGS, submitButtonLabel: 'Send message' },
  };
}

export function createJobApplicationTemplate() {
  const nameGroup = createUuid();
  const emailGroup = createUuid();
  const phoneGroup = createUuid();
  const portfolioGroup = createUuid();
  const roleGroup = createUuid();
  const expGroup = createUuid();
  const pitchGroup = createUuid();
  const resumeGroup = createUuid();
  const col1 = createUuid();
  const col1L = createUuid();
  const col1R = createUuid();
  const col2 = createUuid();
  const col2L = createUuid();
  const col2R = createUuid();

  const blocks = normalizeBlockStream([
    createBlock('FORM_TITLE', 'TEXT', { text: 'Job Application', mentions: [] }),
    createBlock('TEXT', 'TEXT', {
      text: 'Tell us about yourself and the craft you bring. Every application is reviewed personally.',
      mentions: [],
    }),
    createBlock('TITLE', 'QUESTION', {
      text: 'Full name',
      columnListUuid: col1,
      columnUuid: col1L,
      columnRatio: 50,
    }),
    createBlock(
      'INPUT_TEXT',
      'INPUT_TEXT',
      { placeholder: 'Amina Rahman', isRequired: true, columnListUuid: col1, columnUuid: col1L, columnRatio: 50 },
      { groupUuid: nameGroup }
    ),
    createBlock('TITLE', 'QUESTION', {
      text: 'Email address',
      columnListUuid: col1,
      columnUuid: col1R,
      columnRatio: 50,
    }),
    createBlock(
      'INPUT_EMAIL',
      'INPUT_EMAIL',
      { placeholder: 'amina@domain.com', isRequired: true, columnListUuid: col1, columnUuid: col1R, columnRatio: 50 },
      { groupUuid: emailGroup }
    ),
    createBlock('TITLE', 'QUESTION', {
      text: 'Phone number',
      columnListUuid: col2,
      columnUuid: col2L,
      columnRatio: 50,
    }),
    createBlock(
      'INPUT_PHONE_NUMBER',
      'INPUT_PHONE_NUMBER',
      { placeholder: '+60 12-345 6789', isRequired: false, columnListUuid: col2, columnUuid: col2L, columnRatio: 50 },
      { groupUuid: phoneGroup }
    ),
    createBlock('TITLE', 'QUESTION', {
      text: 'Portfolio or LinkedIn URL',
      columnListUuid: col2,
      columnUuid: col2R,
      columnRatio: 50,
    }),
    createBlock(
      'INPUT_LINK',
      'INPUT_LINK',
      { placeholder: 'https://linkedin.com/in/...', isRequired: false, columnListUuid: col2, columnUuid: col2R, columnRatio: 50 },
      { groupUuid: portfolioGroup }
    ),
    createBlock('TITLE', 'QUESTION', { text: 'Role you are applying for' }),
    createBlock('DROPDOWN_OPTION', 'DROPDOWN_OPTION', { text: 'Product Designer', isRequired: true }, { groupUuid: roleGroup }),
    createBlock('DROPDOWN_OPTION', 'DROPDOWN_OPTION', { text: 'Frontend Engineer', isRequired: true }, { groupUuid: roleGroup }),
    createBlock('DROPDOWN_OPTION', 'DROPDOWN_OPTION', { text: 'Backend Engineer', isRequired: true }, { groupUuid: roleGroup }),
    createBlock('DROPDOWN_OPTION', 'DROPDOWN_OPTION', { text: 'Community & Operations', isRequired: true }, { groupUuid: roleGroup }),
    createBlock('TITLE', 'QUESTION', { text: 'Years of relevant experience' }),
    createBlock('INPUT_NUMBER', 'INPUT_NUMBER', { placeholder: '3', isRequired: true }, { groupUuid: expGroup }),

    createBlock('PAGE_BREAK', 'PAGE_BREAK', { isThankYouPage: false, button: { label: 'Continue' } }),

    createBlock('HEADING_2', 'TEXT', { text: 'About your work', mentions: [] }),
    createBlock('TITLE', 'QUESTION', { text: 'Why are you excited about this role?' }),
    createBlock(
      'TEXTAREA',
      'TEXTAREA',
      { placeholder: 'Share a project you are proud of and what drew you to our team...', rows: 4, isRequired: true },
      { groupUuid: pitchGroup }
    ),
    createBlock('TITLE', 'QUESTION', { text: 'Resume / CV (PDF or DOCX)' }),
    createBlock(
      'FILE_UPLOAD',
      'FILE_UPLOAD',
      { accept: '.pdf,.docx', maxSizeMb: 10, isRequired: true },
      { groupUuid: resumeGroup }
    ),
    createBlock('PAGE_BREAK', 'PAGE_BREAK', { isThankYouPage: true, button: { label: 'Submit application' } }),
    createBlock('HEADING_1', 'TEXT', { text: 'Application submitted, {{@Full name|applicant}}.', mentions: [] }),
    createBlock('TEXT', 'TEXT', {
      text: 'Thank you for applying. Save your receipt link below to check your application status anytime.',
      mentions: [],
    }),
  ]);

  return {
    title: 'Job Application',
    blocks,
    questions: reconcileQuestions(blocks),
    settings: { ...DEFAULT_FORM_SETTINGS, submitButtonLabel: 'Submit application' },
  };
}

export function createBugReportTemplate() {
  const titleGroup = createUuid();
  const severityGroup = createUuid();
  const areaGroup = createUuid();
  const stepsGroup = createUuid();
  const fileGroup = createUuid();
  const emailGroup = createUuid();

  const blocks = normalizeBlockStream([
    createBlock('FORM_TITLE', 'TEXT', { text: 'Bug Report', mentions: [] }),
    createBlock('TEXT', 'TEXT', {
      text: 'Spotted something unexpected? Share the details below so engineering can reproduce and resolve it fast.',
      mentions: [],
    }),
    createBlock('TITLE', 'QUESTION', { text: 'Short summary of the issue' }),
    createBlock(
      'INPUT_TEXT',
      'INPUT_TEXT',
      { placeholder: 'e.g. Export CSV button does not respond on Safari', isRequired: true },
      { groupUuid: titleGroup }
    ),
    createBlock('TITLE', 'QUESTION', { text: 'Severity' }),
    createBlock('MULTIPLE_CHOICE_OPTION', 'MULTIPLE_CHOICE_OPTION', { text: 'Critical — blocks core workflow', isRequired: true }, { groupUuid: severityGroup }),
    createBlock('MULTIPLE_CHOICE_OPTION', 'MULTIPLE_CHOICE_OPTION', { text: 'High — major feature broken', isRequired: true }, { groupUuid: severityGroup }),
    createBlock('MULTIPLE_CHOICE_OPTION', 'MULTIPLE_CHOICE_OPTION', { text: 'Medium — workaround available', isRequired: true }, { groupUuid: severityGroup }),
    createBlock('MULTIPLE_CHOICE_OPTION', 'MULTIPLE_CHOICE_OPTION', { text: 'Low — visual or minor polish', isRequired: true }, { groupUuid: severityGroup }),
    createBlock('TITLE', 'QUESTION', { text: 'Affected area' }),
    createBlock('DROPDOWN_OPTION', 'DROPDOWN_OPTION', { text: 'Form builder', isRequired: true }, { groupUuid: areaGroup }),
    createBlock('DROPDOWN_OPTION', 'DROPDOWN_OPTION', { text: 'Live respondent view', isRequired: true }, { groupUuid: areaGroup }),
    createBlock('DROPDOWN_OPTION', 'DROPDOWN_OPTION', { text: 'Responses & exports', isRequired: true }, { groupUuid: areaGroup }),
    createBlock('DROPDOWN_OPTION', 'DROPDOWN_OPTION', { text: 'Account & settings', isRequired: true }, { groupUuid: areaGroup }),
    createBlock('TITLE', 'QUESTION', { text: 'Steps to reproduce' }),
    createBlock(
      'TEXTAREA',
      'TEXTAREA',
      { placeholder: '1. Open...\n2. Click...\n3. Expected vs. actual result...', rows: 4, isRequired: true },
      { groupUuid: stepsGroup }
    ),
    createBlock('TITLE', 'QUESTION', { text: 'Screenshot or log file (optional)' }),
    createBlock(
      'FILE_UPLOAD',
      'FILE_UPLOAD',
      { accept: '.png,.jpg,.jpeg,.pdf,.txt', maxSizeMb: 10, isRequired: false },
      { groupUuid: fileGroup }
    ),
    createBlock('TITLE', 'QUESTION', { text: 'Your email for status updates (optional)' }),
    createBlock('INPUT_EMAIL', 'INPUT_EMAIL', { placeholder: 'you@company.com', isRequired: false }, { groupUuid: emailGroup }),
    createBlock('PAGE_BREAK', 'PAGE_BREAK', { isThankYouPage: true, button: { label: 'Submit report' } }),
    createBlock('HEADING_1', 'TEXT', { text: 'Issue logged.', mentions: [] }),
    createBlock('TEXT', 'TEXT', {
      text: 'Thank you for helping keep things reliable. Use your receipt ID below to follow progress.',
      mentions: [],
    }),
  ]);

  return {
    title: 'Bug Report',
    blocks,
    questions: reconcileQuestions(blocks),
    settings: { ...DEFAULT_FORM_SETTINGS, submitButtonLabel: 'Submit report' },
  };
}

export function createOrderRequestTemplate() {
  const nameGroup = createUuid();
  const emailGroup = createUuid();
  const dateGroup = createUuid();
  const deliveryGroup = createUuid();
  const addressGroup = createUuid();
  const itemsGroup = createUuid();
  const sigGroup = createUuid();
  const colListId = createUuid();
  const colLeftId = createUuid();
  const colRightId = createUuid();

  const blocks = normalizeBlockStream([
    createBlock('FORM_TITLE', 'TEXT', { text: 'Order & Booking Request', mentions: [] }),
    createBlock('TEXT', 'TEXT', {
      text: 'List the items you would like to request and choose your preferred fulfillment option.',
      mentions: [],
    }),
    createBlock('TITLE', 'QUESTION', {
      text: 'Customer name',
      columnListUuid: colListId,
      columnUuid: colLeftId,
      columnRatio: 50,
    }),
    createBlock(
      'INPUT_TEXT',
      'INPUT_TEXT',
      { placeholder: 'Nurul Huda', isRequired: true, columnListUuid: colListId, columnUuid: colLeftId, columnRatio: 50 },
      { groupUuid: nameGroup }
    ),
    createBlock('TITLE', 'QUESTION', {
      text: 'Email address',
      columnListUuid: colListId,
      columnUuid: colRightId,
      columnRatio: 50,
    }),
    createBlock(
      'INPUT_EMAIL',
      'INPUT_EMAIL',
      { placeholder: 'nurul@example.com', isRequired: true, columnListUuid: colListId, columnUuid: colRightId, columnRatio: 50 },
      { groupUuid: emailGroup }
    ),
    createBlock('TITLE', 'QUESTION', { text: 'Preferred fulfillment date' }),
    createBlock('INPUT_DATE', 'INPUT_DATE', { isRequired: true }, { groupUuid: dateGroup }),
    createBlock('TITLE', 'QUESTION', { text: 'Order items' }),
    createBlock(
      'REPEATABLE_TABLE',
      'REPEATABLE_TABLE',
      {
        columns: [
          { id: createShortId(5), label: 'Item name', placeholder: 'e.g. Starter Kit' },
          { id: createShortId(5), label: 'Qty', placeholder: '2' },
          { id: createShortId(5), label: 'Notes', placeholder: 'Color / size' },
        ],
        minRows: 1,
        maxRows: 12,
        allowAddRows: true,
        isRequired: true,
      },
      { groupUuid: itemsGroup }
    ),
    createBlock('TITLE', 'QUESTION', { text: 'Fulfillment method' }),
    createBlock('MULTIPLE_CHOICE_OPTION', 'MULTIPLE_CHOICE_OPTION', { text: 'Standard delivery', isRequired: true }, { groupUuid: deliveryGroup }),
    createBlock('MULTIPLE_CHOICE_OPTION', 'MULTIPLE_CHOICE_OPTION', { text: 'Self pickup', isRequired: true }, { groupUuid: deliveryGroup }),
    createBlock('TITLE', 'QUESTION', { text: 'Delivery address', isHidden: true }),
    createBlock(
      'TEXTAREA',
      'TEXTAREA',
      { placeholder: 'Street address, postal code, and delivery instructions...', rows: 3, isHidden: true, isRequired: false },
      { groupUuid: addressGroup }
    ),
    createBlock('CONDITIONAL_LOGIC', 'CONDITIONAL_LOGIC', {
      logicalOperator: 'AND',
      conditions: [
        {
          id: createUuid(),
          kind: 'SINGLE',
          fieldUuid: deliveryGroup,
          operator: 'IS',
          valueType: 'LITERAL',
          value: 'Standard delivery',
        },
      ],
      actions: [
        { id: createUuid(), type: 'SHOW_BLOCKS', showBlocks: [addressGroup] },
        { id: createUuid(), type: 'REQUIRE_ANSWER', requireAnswer: addressGroup },
      ],
    }),
    createBlock('TITLE', 'QUESTION', { text: 'Confirmation signature' }),
    createBlock('SIGNATURE', 'SIGNATURE', { placeholder: 'Type full name to confirm order', isRequired: true }, { groupUuid: sigGroup }),
    createBlock('PAGE_BREAK', 'PAGE_BREAK', { isThankYouPage: true, button: { label: 'Place request' } }),
    createBlock('HEADING_1', 'TEXT', { text: 'Request received, {{@Customer name|friend}}.', mentions: [] }),
    createBlock('TEXT', 'TEXT', {
      text: 'We will send confirmation and fulfillment updates to {{@Email address|your email}}.',
      mentions: [],
    }),
  ]);

  return {
    title: 'Order & Booking Request',
    blocks,
    questions: reconcileQuestions(blocks),
    settings: { ...DEFAULT_FORM_SETTINGS, submitButtonLabel: 'Place request' },
  };
}

export function createWorkshopRegistrationTemplate() {
  const nameGroup = createUuid();
  const emailGroup = createUuid();
  const trackGroup = createUuid();
  const levelGroup = createUuid();
  const certGroup = createUuid();
  const goalsGroup = createUuid();
  const colListId = createUuid();
  const colLeftId = createUuid();
  const colRightId = createUuid();

  const blocks = normalizeBlockStream([
    createBlock('FORM_TITLE', 'TEXT', { text: 'Workshop Registration', mentions: [] }),
    createBlock('TEXT', 'TEXT', {
      text: 'Reserve your seat for the upcoming hands-on session. Materials will be emailed before we begin.',
      mentions: [],
    }),
    createBlock('TITLE', 'QUESTION', {
      text: 'Participant name',
      columnListUuid: colListId,
      columnUuid: colLeftId,
      columnRatio: 50,
    }),
    createBlock(
      'INPUT_TEXT',
      'INPUT_TEXT',
      { placeholder: 'Daniel Tan', isRequired: true, columnListUuid: colListId, columnUuid: colLeftId, columnRatio: 50 },
      { groupUuid: nameGroup }
    ),
    createBlock('TITLE', 'QUESTION', {
      text: 'Email address',
      columnListUuid: colListId,
      columnUuid: colRightId,
      columnRatio: 50,
    }),
    createBlock(
      'INPUT_EMAIL',
      'INPUT_EMAIL',
      { placeholder: 'daniel@example.com', isRequired: true, columnListUuid: colListId, columnUuid: colRightId, columnRatio: 50 },
      { groupUuid: emailGroup }
    ),
    createBlock('TITLE', 'QUESTION', { text: 'Select your track' }),
    createBlock('DROPDOWN_OPTION', 'DROPDOWN_OPTION', { text: 'Foundations (Beginner)', isRequired: true }, { groupUuid: trackGroup }),
    createBlock('DROPDOWN_OPTION', 'DROPDOWN_OPTION', { text: 'Applied Studio (Intermediate)', isRequired: true }, { groupUuid: trackGroup }),
    createBlock('DROPDOWN_OPTION', 'DROPDOWN_OPTION', { text: 'Deep Dive Lab (Advanced)', isRequired: true }, { groupUuid: trackGroup }),
    createBlock('TITLE', 'QUESTION', { text: 'Current familiarity with the topic' }),
    createBlock(
      'LINEAR_SCALE',
      'LINEAR_SCALE',
      { min: 1, max: 5, minLabel: 'New to this', maxLabel: 'Very experienced', isRequired: true },
      { groupUuid: levelGroup }
    ),
    createBlock('TITLE', 'QUESTION', { text: 'Do you require a certificate of completion?' }),
    createBlock('YES_NO', 'YES_NO', { yesLabel: 'Yes', noLabel: 'No', isRequired: true }, { groupUuid: certGroup }),
    createBlock('TITLE', 'QUESTION', { text: 'What do you hope to learn? (optional)' }),
    createBlock('TEXTAREA', 'TEXTAREA', { placeholder: 'Share any questions or goals...', rows: 3, isRequired: false }, { groupUuid: goalsGroup }),
    createBlock('PAGE_BREAK', 'PAGE_BREAK', { isThankYouPage: true, button: { label: 'Register seat' } }),
    createBlock('HEADING_1', 'TEXT', { text: 'You are registered, {{@Participant name|guest}}!', mentions: [] }),
    createBlock('TEXT', 'TEXT', {
      text: 'Calendar invite and prep notes are on their way to {{@Email address|your email}}.',
      mentions: [],
    }),
  ]);

  return {
    title: 'Workshop Registration',
    blocks,
    questions: reconcileQuestions(blocks),
    settings: { ...DEFAULT_FORM_SETTINGS, submitButtonLabel: 'Register seat' },
  };
}

export const TEMPLATE_GALLERY = [
  {
    id: 'blank-canvas',
    name: 'Blank form',
    category: 'Minimal',
    summary: 'Start from a clean porcelain page — write like a document or type / to insert any block.',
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
    id: 'visual-test-quiz',
    name: 'Visual Test Quiz',
    category: 'Quiz & Assessment',
    summary: 'Multi-page knowledge quiz with embedded images, multiple-choice questions, and automatic live score calculation.',
    build: createVisualTestQuizTemplate,
  },
  {
    id: 'satisfaction-survey',
    name: 'Customer Satisfaction Survey',
    category: 'Feedback',
    summary: '5-star rating, 1–10 NPS scale, multi-select highlights, and conditional follow-up for lower scores.',
    build: createSatisfactionSurveyTemplate,
  },
  {
    id: 'event-rsvp',
    name: 'Event RSVP',
    category: 'Events',
    summary: 'Attendance Yes/No toggle that dynamically reveals guest count, dietary preferences, and host notes.',
    build: createEventRsvpTemplate,
  },
  {
    id: 'contact-us',
    name: 'Contact Us',
    category: 'General',
    summary: 'Simple, clean inquiry form with 2-column contact details, topic selector, and message box.',
    build: createContactUsTemplate,
  },
  {
    id: 'job-application',
    name: 'Job Application',
    category: 'Hiring',
    summary: 'Two-step candidate intake with portfolio link, role dropdown, experience, and resume file upload.',
    build: createJobApplicationTemplate,
  },
  {
    id: 'bug-report',
    name: 'Bug Report',
    category: 'Product',
    summary: 'Structured issue tracker with severity levels, affected area, reproduction steps, and screenshot attachment.',
    build: createBugReportTemplate,
  },
  {
    id: 'order-request',
    name: 'Order & Booking Request',
    category: 'Operations',
    summary: 'Preferred date, repeatable itemised order table, conditional delivery address, and customer signature.',
    build: createOrderRequestTemplate,
  },
  {
    id: 'workshop-registration',
    name: 'Workshop Registration',
    category: 'Education',
    summary: 'Session track selector, familiarity scale, certificate toggle, and participant learning goals.',
    build: createWorkshopRegistrationTemplate,
  },
];
