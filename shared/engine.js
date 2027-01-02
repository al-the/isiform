// Isomorphic zero-DOM 1D block stream engine for isiform
// Uniform 5-key block envelope across 39 core document/form blocks + 2 extended structured blocks (YES_NO, REPEATABLE_TABLE)
import { resolveRichRunsWithMentions, spliceRunsForReplacement } from './richText.js';

export const CORE_BLOCK_TYPES = Object.freeze([
  // Layout & Typography (9)
  'FORM_TITLE',
  'TITLE',
  'HEADING_1',
  'HEADING_2',
  'HEADING_3',
  'TEXT',
  'LABEL',
  'DIVIDER',
  'PAGE_BREAK',
  // Media & Embeds (4)
  'IMAGE',
  'EMBED',
  'EMBED_VIDEO',
  'EMBED_AUDIO',
  // Scalar & Rich Inputs (13)
  'INPUT_TEXT',
  'TEXTAREA',
  'INPUT_NUMBER',
  'INPUT_EMAIL',
  'INPUT_PHONE_NUMBER',
  'INPUT_LINK',
  'INPUT_DATE',
  'INPUT_TIME',
  'FILE_UPLOAD',
  'LINEAR_SCALE',
  'RATING',
  'SIGNATURE',
  'PAYMENT',
  // Sibling Choice & Ranking Option Primitives (5)
  'MULTIPLE_CHOICE_OPTION',
  'CHECKBOX',
  'DROPDOWN_OPTION',
  'MULTI_SELECT_OPTION',
  'RANKING_OPTION',
  // Matrix Primitives (3)
  'MATRIX',
  'MATRIX_ROW',
  'MATRIX_COLUMN',
  // Advanced & Inline Logic (5)
  'HIDDEN_FIELDS',
  'CALCULATED_FIELDS',
  'CONDITIONAL_LOGIC',
  'CAPTCHA',
  'RESPONDENT_COUNTRY',
]);

export const EXTENDED_BLOCK_TYPES = Object.freeze([
  'YES_NO',
  'REPEATABLE_TABLE',
]);

export const BLOCK_TYPES = Object.freeze([
  ...CORE_BLOCK_TYPES,
  ...EXTENDED_BLOCK_TYPES,
]);

export const BLOCK_TYPE_SET = new Set(BLOCK_TYPES);

export const OPTION_BLOCK_TYPES = new Set([
  'MULTIPLE_CHOICE_OPTION',
  'CHECKBOX',
  'DROPDOWN_OPTION',
  'MULTI_SELECT_OPTION',
  'RANKING_OPTION',
]);

export const MULTI_VALUE_WIDGET_TYPES = new Set([
  'CHECKBOX',
  'MULTI_SELECT_OPTION',
  'RANKING_OPTION',
]);

export const INPUT_PRIMITIVE_TYPES = new Set([
  'INPUT_TEXT',
  'TEXTAREA',
  'INPUT_NUMBER',
  'INPUT_EMAIL',
  'INPUT_PHONE_NUMBER',
  'INPUT_LINK',
  'INPUT_DATE',
  'INPUT_TIME',
  'FILE_UPLOAD',
  'LINEAR_SCALE',
  'RATING',
  'SIGNATURE',
  'PAYMENT',
  'MULTIPLE_CHOICE_OPTION',
  'CHECKBOX',
  'DROPDOWN_OPTION',
  'MULTI_SELECT_OPTION',
  'RANKING_OPTION',
  'MATRIX',
  'RESPONDENT_COUNTRY',
  'YES_NO',
  'REPEATABLE_TABLE',
]);

export const ALIGNABLE_LAYOUT_BLOCK_TYPES = new Set([
  'FORM_TITLE',
  'HEADING_1',
  'HEADING_2',
  'HEADING_3',
  'TEXT',
  'LABEL',
  'TITLE',
]);

export const ALIGNABLE_MEDIA_BLOCK_TYPES = new Set([
  'IMAGE',
  'EMBED_VIDEO',
]);

export const ALIGNABLE_BLOCK_TYPES = new Set([
  ...ALIGNABLE_LAYOUT_BLOCK_TYPES,
  ...ALIGNABLE_MEDIA_BLOCK_TYPES,
]);

export function isAlignableBlock(block) {
  return Boolean(
    block &&
      ALIGNABLE_BLOCK_TYPES.has(block.type) &&
      !(block.type === 'TITLE' && block.groupType === 'QUESTION')
  );
}

export function normalizeBlockAlign(rawAlign) {
  return rawAlign === 'center' ? 'center' : 'left';
}

export const COUNTRIES = Object.freeze([
  'Malaysia',
  'Singapore',
  'Indonesia',
  'Thailand',
  'Philippines',
  'Vietnam',
  'Brunei',
  'Australia',
  'New Zealand',
  'Japan',
  'South Korea',
  'India',
  'China',
  'Hong Kong',
  'Taiwan',
  'United Arab Emirates',
  'Saudi Arabia',
  'United Kingdom',
  'United States',
  'Canada',
  'Germany',
  'France',
  'Netherlands',
  'Spain',
  'Italy',
  'Switzerland',
  'Sweden',
  'Norway',
  'Denmark',
  'Finland',
  'Ireland',
  'Belgium',
  'Austria',
  'Poland',
  'Portugal',
  'Turkey',
  'Brazil',
  'Mexico',
  'Argentina',
  'Chile',
  'Colombia',
  'South Africa',
  'Nigeria',
  'Kenya',
  'Egypt',
  'Pakistan',
  'Bangladesh',
  'Sri Lanka',
  'Cambodia',
  'Myanmar',
  'Laos',
  'Other',
]);

export const COMPARISON_OPERATORS = Object.freeze([
  'IS',
  'IS_NOT',
  'IS_ANY_OF',
  'IS_NOT_ANY_OF',
  'IS_EVERY_OF',
  'CONTAINS',
  'DOES_NOT_CONTAIN',
  'STARTS_WITH',
  'DOES_NOT_START_WITH',
  'ENDS_WITH',
  'DOES_NOT_END_WITH',
  'IS_EMPTY',
  'IS_NOT_EMPTY',
  'EQUAL',
  'NOT_EQUAL',
  'GREATER_THAN',
  'LESS_THAN',
  'GREATER_OR_EQUAL_THAN',
  'LESS_OR_EQUAL_THAN',
  'IS_BEFORE',
  'IS_AFTER',
]);

export const OPERATOR_LABELS = Object.freeze({
  IS: 'is',
  IS_NOT: 'is not',
  IS_ANY_OF: 'is any of',
  IS_NOT_ANY_OF: 'is not any of',
  IS_EVERY_OF: 'is every of',
  CONTAINS: 'contains',
  DOES_NOT_CONTAIN: 'does not contain',
  STARTS_WITH: 'starts with',
  DOES_NOT_START_WITH: 'does not start with',
  ENDS_WITH: 'ends with',
  DOES_NOT_END_WITH: 'does not end with',
  IS_EMPTY: 'is empty',
  IS_NOT_EMPTY: 'is not empty',
  EQUAL: 'equals (=)',
  NOT_EQUAL: 'not equal (!=)',
  GREATER_THAN: 'greater than (>)',
  LESS_THAN: 'less than (<)',
  GREATER_OR_EQUAL_THAN: 'greater or equal (>=)',
  LESS_OR_EQUAL_THAN: 'less or equal (<=)',
  IS_BEFORE: 'is before',
  IS_AFTER: 'is after',
});

export function getOperatorsForWidgetType(widgetType) {
  if (
    widgetType === 'INPUT_NUMBER' ||
    widgetType === 'LINEAR_SCALE' ||
    widgetType === 'RATING' ||
    widgetType === 'PAYMENT' ||
    widgetType === 'CALCULATED_FIELDS'
  ) {
    return [
      'EQUAL',
      'NOT_EQUAL',
      'GREATER_THAN',
      'LESS_THAN',
      'GREATER_OR_EQUAL_THAN',
      'LESS_OR_EQUAL_THAN',
      'IS_EMPTY',
      'IS_NOT_EMPTY',
    ];
  }
  if (widgetType === 'INPUT_DATE' || widgetType === 'INPUT_TIME') {
    return ['IS', 'IS_NOT', 'IS_BEFORE', 'IS_AFTER', 'IS_EMPTY', 'IS_NOT_EMPTY'];
  }
  if (
    widgetType === 'MULTIPLE_CHOICE_OPTION' ||
    widgetType === 'DROPDOWN_OPTION' ||
    widgetType === 'RESPONDENT_COUNTRY' ||
    widgetType === 'YES_NO'
  ) {
    return ['IS', 'IS_NOT', 'IS_ANY_OF', 'IS_NOT_ANY_OF', 'IS_EMPTY', 'IS_NOT_EMPTY'];
  }
  if (MULTI_VALUE_WIDGET_TYPES.has(widgetType)) {
    return [
      'CONTAINS',
      'DOES_NOT_CONTAIN',
      'IS_ANY_OF',
      'IS_NOT_ANY_OF',
      'IS_EVERY_OF',
      'IS_EMPTY',
      'IS_NOT_EMPTY',
    ];
  }
  return [
    'IS',
    'IS_NOT',
    'CONTAINS',
    'DOES_NOT_CONTAIN',
    'STARTS_WITH',
    'DOES_NOT_START_WITH',
    'ENDS_WITH',
    'DOES_NOT_END_WITH',
    'IS_EMPTY',
    'IS_NOT_EMPTY',
  ];
}

function randomCryptoBytes(count) {
  const buf = new Uint8Array(count);
  if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(buf);
    return buf;
  }
  throw new Error('Cryptographically secure random generator (crypto.getRandomValues) is unavailable.');
}

export function createUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = randomCryptoBytes(16);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function createShortId(length = 6) {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  const maxByte = Math.floor(256 / alphabet.length) * alphabet.length; // rejection sampling avoids modulo bias
  let out = '';
  while (out.length < length) {
    const bytes = randomCryptoBytes(Math.max(16, length * 2));
    for (let i = 0; i < bytes.length && out.length < length; i += 1) {
      if (bytes[i] < maxByte) {
        out += alphabet[bytes[i] % alphabet.length];
      }
    }
  }
  return out;
}

export function createBlock(type, groupType = type, payload = {}, overrides = {}) {
  const uuid = overrides.uuid || createUuid();
  const groupUuid = overrides.groupUuid || createUuid();
  return {
    uuid,
    type,
    groupUuid,
    groupType,
    payload: { ...payload },
  };
}

export const SLASH_CATALOG = Object.freeze([
  // 1. Questions (Core & Extended Widgets)
  { id: 'q_short', category: 'Questions', label: 'Short answer', description: 'Single-line text question', macro: 'QUESTION', targetType: 'INPUT_TEXT', keywords: ['text', 'short', 'name'] },
  { id: 'q_long', category: 'Questions', label: 'Long answer', description: 'Multi-line paragraph response', macro: 'QUESTION', targetType: 'TEXTAREA', keywords: ['textarea', 'paragraph', 'feedback'] },
  { id: 'q_mc', category: 'Questions', label: 'Multiple choice', description: 'Single-select radio options', macro: 'QUESTION', targetType: 'MULTIPLE_CHOICE_OPTION', keywords: ['radio', 'choice', 'single'] },
  { id: 'q_cb', category: 'Questions', label: 'Checkboxes', description: 'Multi-select checkbox list', macro: 'QUESTION', targetType: 'CHECKBOX', keywords: ['checkbox', 'multiple'] },
  { id: 'q_dd', category: 'Questions', label: 'Dropdown', description: 'Compact single-select menu', macro: 'QUESTION', targetType: 'DROPDOWN_OPTION', keywords: ['select', 'menu'] },
  { id: 'q_ms', category: 'Questions', label: 'Multi-select', description: 'Tag-based multi-option picker', macro: 'QUESTION', targetType: 'MULTI_SELECT_OPTION', keywords: ['tags', 'multi'] },
  { id: 'q_yesno', category: 'Questions', label: 'Yes / No', description: 'Binary Yes or No toggle button', macro: 'QUESTION', targetType: 'YES_NO', keywords: ['yes', 'no', 'boolean', 'toggle'] },
  { id: 'q_table', category: 'Questions', label: 'Repeatable table', description: 'Dynamic multi-row table (add rows on the fly)', macro: 'QUESTION', targetType: 'REPEATABLE_TABLE', keywords: ['table', 'rows', 'line items', 'repeatable'] },
  { id: 'q_num', category: 'Questions', label: 'Number', description: 'Numeric value input', macro: 'QUESTION', targetType: 'INPUT_NUMBER', keywords: ['integer', 'quantity'] },
  { id: 'q_email', category: 'Questions', label: 'Email', description: 'Validated email address', macro: 'QUESTION', targetType: 'INPUT_EMAIL', keywords: ['mail', 'contact'] },
  { id: 'q_phone', category: 'Questions', label: 'Phone number', description: 'Telephone or mobile input', macro: 'QUESTION', targetType: 'INPUT_PHONE_NUMBER', keywords: ['tel', 'mobile'] },
  { id: 'q_link', category: 'Questions', label: 'Link', description: 'Validated website URL', macro: 'QUESTION', targetType: 'INPUT_LINK', keywords: ['url', 'website'] },
  { id: 'q_file', category: 'Questions', label: 'File upload', description: 'Attachment capture', macro: 'QUESTION', targetType: 'FILE_UPLOAD', keywords: ['upload', 'attachment'] },
  { id: 'q_date', category: 'Questions', label: 'Date', description: 'Calendar date picker', macro: 'QUESTION', targetType: 'INPUT_DATE', keywords: ['calendar', 'date'] },
  { id: 'q_time', category: 'Questions', label: 'Time', description: 'Time of day selector', macro: 'QUESTION', targetType: 'INPUT_TIME', keywords: ['clock', 'schedule'] },
  { id: 'q_scale', category: 'Questions', label: 'Linear scale', description: 'Numeric scale (e.g. 1 to 10)', macro: 'QUESTION', targetType: 'LINEAR_SCALE', keywords: ['nps', 'scale', 'score'] },
  { id: 'q_matrix', category: 'Questions', label: 'Matrix', description: 'Grid of rows evaluated across columns', macro: 'QUESTION', targetType: 'MATRIX', keywords: ['grid', 'likert'] },
  { id: 'q_rating', category: 'Questions', label: 'Rating', description: 'Star rating input', macro: 'QUESTION', targetType: 'RATING', keywords: ['stars', 'review'] },
  { id: 'q_ranking', category: 'Questions', label: 'Ranking', description: 'Order items by preference', macro: 'QUESTION', targetType: 'RANKING_OPTION', keywords: ['order', 'sort', 'priority'] },
  { id: 'q_sig', category: 'Questions', label: 'Signature', description: 'Digital signature sign-off', macro: 'QUESTION', targetType: 'SIGNATURE', keywords: ['sign', 'consent'] },

  // 2. Layout blocks (9)
  { id: 'l_form_title', category: 'Layout blocks', label: 'Form title', description: 'Primary document title', macro: 'SINGLE', targetType: 'FORM_TITLE', keywords: ['title'] },
  { id: 'l_h1', category: 'Layout blocks', label: 'Heading 1', description: 'Large section heading', macro: 'SINGLE', targetType: 'HEADING_1', keywords: ['h1', 'header', 'section'] },
  { id: 'l_h2', category: 'Layout blocks', label: 'Heading 2', description: 'Medium subsection heading', macro: 'SINGLE', targetType: 'HEADING_2', keywords: ['h2'] },
  { id: 'l_h3', category: 'Layout blocks', label: 'Heading 3', description: 'Compact heading', macro: 'SINGLE', targetType: 'HEADING_3', keywords: ['h3'] },
  { id: 'l_text', category: 'Layout blocks', label: 'Text', description: 'Body copy or statement with @ piping', macro: 'SINGLE', targetType: 'TEXT', keywords: ['paragraph', 'statement', 'copy'] },
  { id: 'l_label', category: 'Layout blocks', label: 'Label', description: 'Subtle caption or helper note', macro: 'SINGLE', targetType: 'LABEL', keywords: ['caption', 'hint'] },
  { id: 'l_divider', category: 'Layout blocks', label: 'Divider', description: 'Minimal horizontal divider', macro: 'SINGLE', targetType: 'DIVIDER', keywords: ['hr', 'line'] },
  { id: 'l_page', category: 'Layout blocks', label: 'Page break', description: 'Split form into multi-step pages', macro: 'SINGLE', targetType: 'PAGE_BREAK', keywords: ['page', 'step', 'next'] },
  { id: 'l_thanks', category: 'Layout blocks', label: 'Thank you page', description: 'Custom confirmation & receipt screen', macro: 'THANK_YOU', targetType: 'PAGE_BREAK', keywords: ['thank', 'end', 'receipt'] },

  // 3. Embed blocks (4)
  { id: 'e_image', category: 'Embed blocks', label: 'Image', description: 'Inline image URL', macro: 'SINGLE', targetType: 'IMAGE', keywords: ['photo', 'picture'] },
  { id: 'e_video', category: 'Embed blocks', label: 'Video', description: 'Embedded video player', macro: 'SINGLE', targetType: 'EMBED_VIDEO', keywords: ['youtube', 'vimeo'] },
  { id: 'e_audio', category: 'Embed blocks', label: 'Audio', description: 'Embedded audio clip', macro: 'SINGLE', targetType: 'EMBED_AUDIO', keywords: ['audio', 'mp3'] },
  { id: 'e_embed', category: 'Embed blocks', label: 'Embed', description: 'External webpage iframe', macro: 'SINGLE', targetType: 'EMBED', keywords: ['iframe', 'widget'] },

  // 4. Advanced blocks (5)
  { id: 'a_logic', category: 'Advanced blocks', label: 'Conditional logic', description: 'When / Then branching, visibility & math', macro: 'SINGLE', targetType: 'CONDITIONAL_LOGIC', keywords: ['logic', 'branch', 'when', 'if'] },
  { id: 'a_calc', category: 'Advanced blocks', label: 'Calculated fields', description: 'Variables for dynamic pricing or scoring', macro: 'SINGLE', targetType: 'CALCULATED_FIELDS', keywords: ['calc', 'math', 'score', 'price'] },
  { id: 'a_hidden', category: 'Advanced blocks', label: 'Hidden fields', description: 'Read URL query params (e.g. ?utm_source=...)', macro: 'SINGLE', targetType: 'HIDDEN_FIELDS', keywords: ['hidden', 'utm', 'query'] },
  { id: 'a_country', category: 'Advanced blocks', label: 'Respondent country', description: 'Country / region picker', macro: 'QUESTION', targetType: 'RESPONDENT_COUNTRY', keywords: ['country', 'region'] },
  { id: 'a_shield', category: 'Advanced blocks', label: 'Submission shield', description: 'Invisible honeypot spam guard', macro: 'SINGLE', targetType: 'CAPTCHA', keywords: ['spam', 'bot', 'shield'] },

  // 5. Input blocks (Bare primitives without TITLE prompt)
  { id: 'i_short', category: 'Input blocks', label: 'Short answer input', description: 'Bare single-line input', macro: 'BARE_INPUT', targetType: 'INPUT_TEXT', keywords: ['bare', 'input'] },
  { id: 'i_long', category: 'Input blocks', label: 'Long answer input', description: 'Bare multi-line textarea', macro: 'BARE_INPUT', targetType: 'TEXTAREA', keywords: ['bare', 'textarea'] },
  { id: 'i_mc', category: 'Input blocks', label: 'Multiple choice options', description: 'Bare radio options', macro: 'BARE_INPUT', targetType: 'MULTIPLE_CHOICE_OPTION', keywords: ['bare', 'radio'] },
  { id: 'i_cb', category: 'Input blocks', label: 'Checkboxes options', description: 'Bare checkbox options', macro: 'BARE_INPUT', targetType: 'CHECKBOX', keywords: ['bare', 'checkbox'] },
  { id: 'i_dd', category: 'Input blocks', label: 'Dropdown options', description: 'Bare dropdown options', macro: 'BARE_INPUT', targetType: 'DROPDOWN_OPTION', keywords: ['bare', 'dropdown'] },
  { id: 'i_ms', category: 'Input blocks', label: 'Multi-select options', description: 'Bare multi-select options', macro: 'BARE_INPUT', targetType: 'MULTI_SELECT_OPTION', keywords: ['bare', 'multiselect'] },
  { id: 'i_yesno', category: 'Input blocks', label: 'Yes / No toggle', description: 'Bare Yes/No binary control', macro: 'BARE_INPUT', targetType: 'YES_NO', keywords: ['bare', 'yes', 'no'] },
  { id: 'i_table', category: 'Input blocks', label: 'Repeatable table grid', description: 'Bare dynamic multi-row table', macro: 'BARE_INPUT', targetType: 'REPEATABLE_TABLE', keywords: ['bare', 'table'] },
  { id: 'i_num', category: 'Input blocks', label: 'Number input', description: 'Bare numeric input', macro: 'BARE_INPUT', targetType: 'INPUT_NUMBER', keywords: ['bare', 'number'] },
  { id: 'i_email', category: 'Input blocks', label: 'Email input', description: 'Bare email input', macro: 'BARE_INPUT', targetType: 'INPUT_EMAIL', keywords: ['bare', 'email'] },
  { id: 'i_phone', category: 'Input blocks', label: 'Phone input', description: 'Bare phone input', macro: 'BARE_INPUT', targetType: 'INPUT_PHONE_NUMBER', keywords: ['bare', 'phone'] },
  { id: 'i_link', category: 'Input blocks', label: 'Link input', description: 'Bare URL input', macro: 'BARE_INPUT', targetType: 'INPUT_LINK', keywords: ['bare', 'url'] },
  { id: 'i_file', category: 'Input blocks', label: 'File upload input', description: 'Bare file attachment input', macro: 'BARE_INPUT', targetType: 'FILE_UPLOAD', keywords: ['bare', 'file'] },
  { id: 'i_date', category: 'Input blocks', label: 'Date input', description: 'Bare date input', macro: 'BARE_INPUT', targetType: 'INPUT_DATE', keywords: ['bare', 'date'] },
  { id: 'i_time', category: 'Input blocks', label: 'Time input', description: 'Bare time input', macro: 'BARE_INPUT', targetType: 'INPUT_TIME', keywords: ['bare', 'time'] },
  { id: 'i_scale', category: 'Input blocks', label: 'Linear scale input', description: 'Bare 1–10 scale', macro: 'BARE_INPUT', targetType: 'LINEAR_SCALE', keywords: ['bare', 'scale'] },
  { id: 'i_matrix', category: 'Input blocks', label: 'Matrix input', description: 'Bare matrix grid', macro: 'BARE_INPUT', targetType: 'MATRIX', keywords: ['bare', 'matrix'] },
  { id: 'i_rating', category: 'Input blocks', label: 'Rating input', description: 'Bare star rating', macro: 'BARE_INPUT', targetType: 'RATING', keywords: ['bare', 'rating'] },
  { id: 'i_ranking', category: 'Input blocks', label: 'Ranking options', description: 'Bare ranking list', macro: 'BARE_INPUT', targetType: 'RANKING_OPTION', keywords: ['bare', 'ranking'] },
  { id: 'i_sig', category: 'Input blocks', label: 'Signature input', description: 'Bare signature field', macro: 'BARE_INPUT', targetType: 'SIGNATURE', keywords: ['bare', 'signature'] },
]);

export function instantiateCatalogItem(item) {
  const targetType = item.targetType;
  const isQuestionMacro = item.macro === 'QUESTION';
  const isThankYou = item.macro === 'THANK_YOU';
  const out = [];

  if (isQuestionMacro) {
    out.push(
      createBlock('TITLE', 'QUESTION', {
        text: item.label,
        mentions: [],
        isHidden: false,
      })
    );
  }

  if (OPTION_BLOCK_TYPES.has(targetType)) {
    const sharedGroupUuid = createUuid();
    const defaults =
      targetType === 'RANKING_OPTION'
        ? ['Option 1', 'Option 2', 'Option 3']
        : ['Option 1', 'Option 2'];
    defaults.forEach((optText, idx) => {
      out.push(
        createBlock(
          targetType,
          targetType,
          {
            text: optText,
            index: idx,
            isFirst: idx === 0,
            isLast: idx === defaults.length - 1,
            isRequired: isQuestionMacro,
            isHidden: false,
          },
          { groupUuid: sharedGroupUuid }
        )
      );
    });
    return out;
  }

  if (targetType === 'REPEATABLE_TABLE') {
    out.push(
      createBlock('REPEATABLE_TABLE', 'REPEATABLE_TABLE', {
        columns: [
          { id: createShortId(5), label: 'Item / Name', placeholder: 'Enter item...' },
          { id: createShortId(5), label: 'Details / Role', placeholder: 'Enter details...' },
          { id: createShortId(5), label: 'Amount / Qty', placeholder: '0' },
        ],
        minRows: 1,
        maxRows: 10,
        allowAddRows: true,
        isRequired: isQuestionMacro,
        isHidden: false,
      })
    );
    return out;
  }

  if (targetType === 'MATRIX') {
    const matrixGroupUuid = createUuid();
    out.push(
      createBlock(
        'MATRIX',
        'MATRIX',
        { isRequired: isQuestionMacro, isHidden: false },
        { groupUuid: matrixGroupUuid }
      ),
      createBlock('MATRIX_ROW', 'MATRIX', { text: 'Row 1', index: 0 }, { groupUuid: matrixGroupUuid }),
      createBlock('MATRIX_ROW', 'MATRIX', { text: 'Row 2', index: 1 }, { groupUuid: matrixGroupUuid }),
      createBlock('MATRIX_COLUMN', 'MATRIX', { text: 'Low', index: 0 }, { groupUuid: matrixGroupUuid }),
      createBlock('MATRIX_COLUMN', 'MATRIX', { text: 'Medium', index: 1 }, { groupUuid: matrixGroupUuid }),
      createBlock('MATRIX_COLUMN', 'MATRIX', { text: 'High', index: 2 }, { groupUuid: matrixGroupUuid })
    );
    return out;
  }

  if (targetType === 'PAGE_BREAK') {
    out.push(
      createBlock('PAGE_BREAK', 'PAGE_BREAK', {
        index: 0,
        isFirst: true,
        isLast: true,
        isThankYouPage: isThankYou,
        isFolded: false,
        button: { label: isThankYou ? 'Submit' : 'Next' },
      })
    );
    if (isThankYou) {
      out.push(
        createBlock('HEADING_1', 'TEXT', {
          text: 'Thank you',
          mentions: [],
        }),
        createBlock('TEXT', 'TEXT', {
          text: 'Your submission has been received.',
          mentions: [],
        })
      );
    }
    return out;
  }

  if (targetType === 'CONDITIONAL_LOGIC') {
    out.push(
      createBlock('CONDITIONAL_LOGIC', 'CONDITIONAL_LOGIC', {
        logicalOperator: 'AND',
        conditions: [
          {
            id: createUuid(),
            kind: 'SINGLE',
            fieldUuid: '',
            operator: 'IS',
            valueType: 'LITERAL',
            value: '',
          },
        ],
        actions: [
          {
            id: createUuid(),
            type: 'SHOW_BLOCKS',
            showBlocks: [],
          },
        ],
      })
    );
    return out;
  }

  if (targetType === 'HIDDEN_FIELDS') {
    out.push(
      createBlock('HIDDEN_FIELDS', 'HIDDEN_FIELDS', {
        fields: [{ uuid: createUuid(), name: 'utm_source', defaultValue: '' }],
      })
    );
    return out;
  }

  if (targetType === 'CALCULATED_FIELDS') {
    out.push(
      createBlock('CALCULATED_FIELDS', 'CALCULATED_FIELDS', {
        fields: [{ uuid: createUuid(), name: 'score', type: 'NUMBER', initialValue: 0 }],
      })
    );
    return out;
  }

  const defaultPayloads = {
    FORM_TITLE: { text: 'Untitled', mentions: [] },
    HEADING_1: { text: 'Heading 1', mentions: [] },
    HEADING_2: { text: 'Heading 2', mentions: [] },
    HEADING_3: { text: 'Heading 3', mentions: [] },
    TEXT: { text: '', placeholder: "Type '/' for blocks or '@' to mention...", mentions: [] },
    LABEL: { text: 'Helper note', mentions: [] },
    DIVIDER: {},
    IMAGE: { url: '', alt: 'Image', caption: '' },
    EMBED_VIDEO: { url: '', caption: '' },
    EMBED_AUDIO: { url: '', caption: '' },
    EMBED: { url: '', height: 320 },
    INPUT_TEXT: { placeholder: '', isRequired: isQuestionMacro, isHidden: false },
    TEXTAREA: { placeholder: '', rows: 3, isRequired: isQuestionMacro, isHidden: false },
    INPUT_NUMBER: { placeholder: '', isRequired: isQuestionMacro, isHidden: false },
    INPUT_EMAIL: { placeholder: 'name@example.com', isRequired: isQuestionMacro, isHidden: false },
    INPUT_PHONE_NUMBER: { placeholder: '+60 12-345 6789', isRequired: isQuestionMacro, isHidden: false },
    INPUT_LINK: { placeholder: 'https://', isRequired: isQuestionMacro, isHidden: false },
    INPUT_DATE: { isRequired: isQuestionMacro, isHidden: false },
    INPUT_TIME: { isRequired: isQuestionMacro, isHidden: false },
    FILE_UPLOAD: { accept: '.pdf,.png,.jpg,.docx', maxSizeMb: 10, isRequired: isQuestionMacro, isHidden: false },
    LINEAR_SCALE: { min: 1, max: 10, minLabel: 'Not likely', maxLabel: 'Very likely', isRequired: isQuestionMacro, isHidden: false },
    RATING: { maxStars: 5, isRequired: isQuestionMacro, isHidden: false },
    SIGNATURE: { placeholder: 'Type full name to sign', isRequired: isQuestionMacro, isHidden: false },
    PAYMENT: { currency: 'USD', baseAmount: 29, amountFieldUuid: '', description: 'Checkout total', isRequired: isQuestionMacro, isHidden: false },
    RESPONDENT_COUNTRY: { placeholder: 'Select country', isRequired: isQuestionMacro, isHidden: false },
    YES_NO: { yesLabel: 'Yes', noLabel: 'No', isRequired: isQuestionMacro, isHidden: false },
    CAPTCHA: { mode: 'honeypot', label: 'Spam protection active' },
  };

  out.push(
    createBlock(
      targetType,
      INPUT_PRIMITIVE_TYPES.has(targetType) ? targetType : 'TEXT',
      defaultPayloads[targetType] || { text: '' }
    )
  );
  return out;
}

export function normalizeBlockStream(rawBlocks) {
  if (!Array.isArray(rawBlocks)) return [];
  const blocks = rawBlocks.map((b) => {
    const type = BLOCK_TYPE_SET.has(b.type) ? b.type : 'TEXT';
    const groupType = String(b.groupType || b.type || 'TEXT');
    const payload = b.payload && typeof b.payload === 'object' ? { ...b.payload } : {};
    if ('align' in payload) {
      if (isAlignableBlock({ type, groupType }) && payload.align === 'center') {
        payload.align = 'center';
      } else {
        delete payload.align;
      }
    }
    return {
      uuid: String(b.uuid || createUuid()),
      type,
      groupUuid: String(b.groupUuid || createUuid()),
      groupType,
      payload,
    };
  });

  const optionGroups = new Map();
  const pageBreaks = [];

  blocks.forEach((block) => {
    if (OPTION_BLOCK_TYPES.has(block.type)) {
      if (!optionGroups.has(block.groupUuid)) optionGroups.set(block.groupUuid, []);
      optionGroups.get(block.groupUuid).push(block);
    } else if (block.type === 'PAGE_BREAK') {
      pageBreaks.push(block);
    }
  });

  for (const siblings of optionGroups.values()) {
    const sharedRequired = siblings.some((s) => Boolean(s.payload.isRequired));
    const sharedHidden = siblings.every((s) => Boolean(s.payload.isHidden));
    siblings.forEach((sib, idx) => {
      sib.payload.index = idx;
      sib.payload.isFirst = idx === 0;
      sib.payload.isLast = idx === siblings.length - 1;
      sib.payload.isRequired = sharedRequired;
      sib.payload.isHidden = sharedHidden;
    });
  }

  pageBreaks.forEach((pb, idx) => {
    pb.payload.index = idx;
    pb.payload.isFirst = idx === 0;
    pb.payload.isLast = idx === pageBreaks.length - 1;
  });

  return blocks;
}

export function validateBlockStream(blocks) {
  if (!Array.isArray(blocks)) {
    return { valid: false, status: 400, error: 'blocks must be an ordered 1D array.' };
  }
  const seenUuids = new Set();
  for (let i = 0; i < blocks.length; i += 1) {
    const b = blocks[i];
    if (!b || typeof b !== 'object') {
      return { valid: false, status: 400, error: `Block at index ${i} must be an object.` };
    }
    if (!b.uuid || typeof b.uuid !== 'string') {
      return { valid: false, status: 400, error: `Block at index ${i} is missing uuid.` };
    }
    if (seenUuids.has(b.uuid)) {
      return { valid: false, status: 400, error: `Duplicate block uuid "${b.uuid}" rejected.` };
    }
    seenUuids.add(b.uuid);
    if (!BLOCK_TYPE_SET.has(b.type)) {
      return { valid: false, status: 400, error: `Unsupported BlockType "${b.type}" at index ${i}.` };
    }
    if (!b.groupUuid || typeof b.groupUuid !== 'string') {
      return { valid: false, status: 400, error: `Block "${b.uuid}" is missing groupUuid.` };
    }
    if (!b.groupType || typeof b.groupType !== 'string') {
      return { valid: false, status: 400, error: `Block "${b.uuid}" is missing groupType.` };
    }
    if (!b.payload || typeof b.payload !== 'object' || Array.isArray(b.payload)) {
      return { valid: false, status: 400, error: `Block "${b.uuid}" payload must be an object.` };
    }
  }
  return { valid: true, status: 200 };
}

export function extractFormTitle(blocks) {
  if (!Array.isArray(blocks)) return 'Untitled';
  const titleBlock = blocks.find((b) => b.type === 'FORM_TITLE');
  const raw = titleBlock?.payload?.text?.trim();
  return raw || 'Untitled';
}

const NON_CONTENT_INTRO_TYPES = new Set([
  'HIDDEN_FIELDS',
  'CALCULATED_FIELDS',
  'CONDITIONAL_LOGIC',
  'DIVIDER',
  'LABEL',
]);

function truncateClean(str, maxLen = 160) {
  const clean = String(str || '').replace(/\s+/g, ' ').trim();
  if (!clean || clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace > Math.floor(maxLen * 0.6) ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.replace(/[.,;:!?-]+$/, '').trim()}…`;
}

export function extractFormDescription(blocks, maxLen = 160) {
  if (!Array.isArray(blocks)) return '';
  const titleIdx = blocks.findIndex((b) => b && b.type === 'FORM_TITLE');
  const startIdx = titleIdx >= 0 ? titleIdx + 1 : 0;
  const parts = [];

  for (let i = startIdx; i < blocks.length; i += 1) {
    const b = blocks[i];
    if (!b || typeof b !== 'object') continue;
    if (NON_CONTENT_INTRO_TYPES.has(b.type)) continue;
    if (b.type === 'TEXT') {
      const text = String(b.payload?.text || '').replace(/\s+/g, ' ').trim();
      if (text) parts.push(text);
      if (parts.join(' ').length >= maxLen) break;
      continue;
    }
    break;
  }

  return truncateClean(parts.join(' '), maxLen);
}

function escapeHtmlMeta(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildFormShareMeta({ formId, title, description = '', origin = 'https://isiform.dev' } = {}) {
  const safeOrigin = String(origin || 'https://isiform.dev').trim().replace(/\/+$/, '');
  const cleanTitle = String(title || '').replace(/\s+/g, ' ').trim() || 'Form';
  const cleanDesc = truncateClean(description, 140);
  const trademark = 'Made with isiform';
  const ogDescription = cleanDesc ? `${cleanDesc} · ${trademark}` : trademark;
  const pageTitle = `${cleanTitle} — ${trademark}`;
  const url = formId ? `${safeOrigin}/r/${encodeURIComponent(formId)}` : `${safeOrigin}/`;
  const imageUrl = `${safeOrigin}/isiform-logo.png`;

  return {
    pageTitle,
    title: cleanTitle,
    description: ogDescription,
    siteName: trademark,
    url,
    imageUrl,
    imageAlt: `${cleanTitle} — ${trademark}`,
    imageWidth: 1625,
    imageHeight: 933,
    imageType: 'image/png',
    robots: 'noindex, follow',
  };
}

export function injectFormMetaIntoHtml(html, meta) {
  if (!html || !meta) return html;
  const t = escapeHtmlMeta(meta.title);
  const pt = escapeHtmlMeta(meta.pageTitle);
  const d = escapeHtmlMeta(meta.description);
  const sn = escapeHtmlMeta(meta.siteName);
  const u = escapeHtmlMeta(meta.url);
  const img = escapeHtmlMeta(meta.imageUrl);
  const imgAlt = escapeHtmlMeta(meta.imageAlt);
  const robots = escapeHtmlMeta(meta.robots || 'noindex, follow');

  const metaBlock = [
    `<title>${pt}</title>`,
    `<link rel="canonical" href="${u}" />`,
    `<meta name="robots" content="${robots}" />`,
    `<meta name="description" content="${d}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${sn}" />`,
    `<meta property="og:locale" content="en_US" />`,
    `<meta property="og:url" content="${u}" />`,
    `<meta property="og:title" content="${t}" />`,
    `<meta property="og:description" content="${d}" />`,
    `<meta property="og:image" content="${img}" />`,
    `<meta property="og:image:secure_url" content="${img}" />`,
    `<meta property="og:image:type" content="${escapeHtmlMeta(meta.imageType || 'image/png')}" />`,
    `<meta property="og:image:width" content="${escapeHtmlMeta(meta.imageWidth || 1625)}" />`,
    `<meta property="og:image:height" content="${escapeHtmlMeta(meta.imageHeight || 933)}" />`,
    `<meta property="og:image:alt" content="${imgAlt}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${t}" />`,
    `<meta name="twitter:description" content="${d}" />`,
    `<meta name="twitter:image" content="${img}" />`,
    `<meta name="twitter:image:alt" content="${imgAlt}" />`,
  ].join('\n    ');

  let out = String(html);
  out = out.replace(/<title>[\s\S]*?<\/title>/i, '');
  out = out.replace(/<link\s+rel=["']canonical["'][^>]*\/?>/gi, '');
  out = out.replace(
    /<meta\s+(?:name=["'](?:robots|description|twitter:[^"']+)["']|property=["']og:[^"']+["'])[^>]*\/?>/gi,
    ''
  );

  if (/<\/head>/i.test(out)) {
    return out.replace(/<\/head>/i, () => `    ${metaBlock}\n  </head>`);
  }
  return `${metaBlock}\n${out}`;
}

function escapeHtmlEmbedAttr(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function isTransparentEmbedParams(input) {
  if (!input) return false;
  let transparentVal = '';
  let bgVal = '';

  if (typeof input === 'string') {
    const sp = new URLSearchParams(input.startsWith('?') ? input.slice(1) : input);
    transparentVal = sp.get('transparent') || '';
    bgVal = sp.get('bg') || '';
  } else if (typeof URLSearchParams !== 'undefined' && input instanceof URLSearchParams) {
    transparentVal = input.get('transparent') || '';
    bgVal = input.get('bg') || '';
  } else if (typeof input === 'object') {
    transparentVal = input.transparent != null ? String(input.transparent) : '';
    bgVal = input.bg != null ? String(input.bg) : '';
  }

  const normTransparent = transparentVal.trim().toLowerCase();
  if (normTransparent === '1' || normTransparent === 'true' || normTransparent === 'yes') {
    return true;
  }
  const normBg = bgVal.trim().toLowerCase();
  if (normBg === 'transparent') {
    return true;
  }
  return false;
}

export function buildFormEmbedUrl(shareUrl, { transparent = false } = {}) {
  const base = String(shareUrl || '').trim();
  if (!base || !transparent) return base;
  const [withoutHash, hashPart] = base.split('#');
  const [pathPart, existingQuery = ''] = withoutHash.split('?');
  const sp = new URLSearchParams(existingQuery);
  sp.set('transparent', '1');
  const qs = sp.toString();
  const rebuilt = qs ? `${pathPart}?${qs}` : pathPart;
  return hashPart !== undefined ? `${rebuilt}#${hashPart}` : rebuilt;
}

export function buildFormEmbedSnippet({
  shareUrl,
  title = '',
  transparent = false,
  height = 640,
} = {}) {
  const embedSrc = buildFormEmbedUrl(shareUrl, { transparent });
  const safeHeight = Number.isFinite(Number(height)) && Number(height) > 0 ? Math.round(Number(height)) : 640;
  const escapedSrc = escapeHtmlEmbedAttr(embedSrc);
  const escapedTitle = escapeHtmlEmbedAttr(title);
  if (transparent) {
    return `<iframe src="${escapedSrc}" width="100%" height="${safeHeight}" frameborder="0" allowtransparency="true" style="background: transparent;" title="${escapedTitle}"></iframe>`;
  }
  return `<iframe src="${escapedSrc}" width="100%" height="${safeHeight}" frameborder="0" title="${escapedTitle}"></iframe>`;
}

export function cloneBlocksForDuplicate(rawBlocks, copyTitle) {
  const normalized = normalizeBlockStream(rawBlocks);
  const idMap = new Map();

  normalized.forEach((b) => {
    if (b.uuid && !idMap.has(b.uuid)) idMap.set(b.uuid, createUuid());
    if (b.groupUuid && !idMap.has(b.groupUuid)) idMap.set(b.groupUuid, createUuid());
  });

  const remapValue = (val) => {
    if (typeof val === 'string') {
      if (idMap.has(val)) return idMap.get(val);
      if (val.includes('{{@')) {
        return val.replace(/\{\{@([^}|]+)(\|[^}]*)?\}\}/g, (match, ref, fallback = '') => {
          const trimmed = ref.trim();
          return idMap.has(trimmed) ? `{{@${idMap.get(trimmed)}${fallback}}}` : match;
        });
      }
      return val;
    }
    if (Array.isArray(val)) {
      return val.map(remapValue);
    }
    if (val && typeof val === 'object') {
      const next = {};
      Object.keys(val).forEach((k) => {
        next[k] = remapValue(val[k]);
      });
      return next;
    }
    return val;
  };

  const cloned = normalized.map((b) => ({
    ...b,
    uuid: idMap.get(b.uuid) || createUuid(),
    groupUuid: idMap.get(b.groupUuid) || createUuid(),
    payload: remapValue(b.payload || {}),
  }));

  const safeTitle = typeof copyTitle === 'string' ? copyTitle.slice(0, 300) : '';
  const titleIdx = cloned.findIndex((b) => b.type === 'FORM_TITLE');
  if (titleIdx >= 0) {
    const titleBlock = cloned[titleIdx];
    const origText = typeof titleBlock.payload?.text === 'string' ? titleBlock.payload.text : '';
    const nextPayload = { ...(titleBlock.payload || {}), text: safeTitle };
    if (Array.isArray(nextPayload.richRuns) && nextPayload.richRuns.length > 0) {
      if (origText && safeTitle.startsWith(origText)) {
        const suffix = safeTitle.slice(origText.length);
        const spliced = spliceRunsForReplacement(
          origText,
          nextPayload.richRuns,
          origText.length,
          origText.length,
          suffix,
          {}
        );
        if (spliced.richRuns) nextPayload.richRuns = spliced.richRuns;
        else delete nextPayload.richRuns;
      } else {
        delete nextPayload.richRuns;
      }
    }
    cloned[titleIdx] = { ...titleBlock, payload: nextPayload };
  } else if (safeTitle) {
    cloned.unshift(createBlock('FORM_TITLE', 'FORM_TITLE', { text: safeTitle }));
  }

  return normalizeBlockStream(cloned);
}

export function buildWidgetUnits(blocks) {
  const units = [];
  const seenUnitIds = new Set();
  const makeUniqueUnitId = (baseId) => {
    const base = String(baseId || createUuid());
    if (!seenUnitIds.has(base)) {
      seenUnitIds.add(base);
      return base;
    }
    let suffix = 2;
    while (seenUnitIds.has(`${base}__${suffix}`)) suffix += 1;
    const unique = `${base}__${suffix}`;
    seenUnitIds.add(unique);
    return unique;
  };
  let i = 0;

  while (i < blocks.length) {
    const block = blocks[i];

    if (block.type === 'TITLE' && block.groupType === 'QUESTION') {
      const next = blocks[i + 1];
      if (next && INPUT_PRIMITIVE_TYPES.has(next.type)) {
        const targetGroupUuid = next.groupUuid;
        const memberBlocks = [];
        let j = i + 1;
        while (j < blocks.length && blocks[j].groupUuid === targetGroupUuid) {
          memberBlocks.push(blocks[j]);
          j += 1;
        }
        units.push({
          unitId: makeUniqueUnitId(targetGroupUuid),
          kind: 'QUESTION_WIDGET',
          widgetType: next.type,
          groupUuid: targetGroupUuid,
          titleBlock: block,
          blocks: memberBlocks,
          allBlockUuids: [block.uuid, ...memberBlocks.map((m) => m.uuid)],
          columnListUuid: block.payload?.columnListUuid || next.payload?.columnListUuid || null,
          columnUuid: block.payload?.columnUuid || next.payload?.columnUuid || null,
          columnRatio: Number(block.payload?.columnRatio || next.payload?.columnRatio || 100),
        });
        i = j;
        continue;
      }
    }

    if (OPTION_BLOCK_TYPES.has(block.type) || block.type === 'MATRIX') {
      const targetGroupUuid = block.groupUuid;
      const memberBlocks = [];
      let j = i;
      while (j < blocks.length && blocks[j].groupUuid === targetGroupUuid) {
        memberBlocks.push(blocks[j]);
        j += 1;
      }
      units.push({
        unitId: makeUniqueUnitId(targetGroupUuid),
        kind: 'INPUT_WIDGET',
        widgetType: block.type,
        groupUuid: targetGroupUuid,
        titleBlock: null,
        blocks: memberBlocks,
        allBlockUuids: memberBlocks.map((m) => m.uuid),
        columnListUuid: block.payload?.columnListUuid || null,
        columnUuid: block.payload?.columnUuid || null,
        columnRatio: Number(block.payload?.columnRatio || 100),
      });
      i = j;
      continue;
    }

    if (INPUT_PRIMITIVE_TYPES.has(block.type)) {
      units.push({
        unitId: makeUniqueUnitId(block.groupUuid),
        kind: 'INPUT_WIDGET',
        widgetType: block.type,
        groupUuid: block.groupUuid,
        titleBlock: null,
        blocks: [block],
        allBlockUuids: [block.uuid],
        columnListUuid: block.payload?.columnListUuid || null,
        columnUuid: block.payload?.columnUuid || null,
        columnRatio: Number(block.payload?.columnRatio || 100),
      });
      i += 1;
      continue;
    }

    units.push({
      unitId: makeUniqueUnitId(block.uuid),
      kind: block.type === 'PAGE_BREAK' ? 'PAGE_BREAK' : 'STATIC_BLOCK',
      widgetType: block.type,
      groupUuid: block.groupUuid,
      titleBlock: null,
      blocks: [block],
      allBlockUuids: [block.uuid],
      columnListUuid: block.payload?.columnListUuid || null,
      columnUuid: block.payload?.columnUuid || null,
      columnRatio: Number(block.payload?.columnRatio || 100),
    });
    i += 1;
  }

  return units;
}

export function listReferenceableFields(blocks) {
  const units = buildWidgetUnits(blocks);
  const fields = [];
  const seenFieldUuids = new Set();
  const pushUniqueField = (entry) => {
    if (!entry?.uuid || seenFieldUuids.has(entry.uuid)) return;
    seenFieldUuids.add(entry.uuid);
    fields.push(entry);
  };

  units.forEach((unit, idx) => {
    if (unit.kind === 'QUESTION_WIDGET' || unit.kind === 'INPUT_WIDGET') {
      const label =
        unit.titleBlock?.payload?.text?.trim() ||
        unit.blocks[0]?.payload?.placeholder?.trim() ||
        `${unit.widgetType} #${idx + 1}`;
      let options = [];
      if (OPTION_BLOCK_TYPES.has(unit.widgetType)) {
        options = unit.blocks.map((b) => ({ uuid: b.uuid, text: b.payload?.text || '' }));
      } else if (unit.widgetType === 'YES_NO') {
        const b0 = unit.blocks[0];
        options = [
          { uuid: `${b0.uuid}_yes`, text: b0.payload?.yesLabel || 'Yes' },
          { uuid: `${b0.uuid}_no`, text: b0.payload?.noLabel || 'No' },
        ];
      }
      pushUniqueField({
        uuid: unit.groupUuid,
        fieldCategory: 'INPUT_FIELD',
        widgetType: unit.widgetType,
        label,
        options,
        blockUuids: unit.allBlockUuids,
      });
    } else {
      const block = unit.blocks[0];
      if (block.type === 'HIDDEN_FIELDS' && Array.isArray(block.payload?.fields)) {
        block.payload.fields.forEach((hf) => {
          if (hf && hf.uuid) {
            pushUniqueField({
              uuid: hf.uuid,
              fieldCategory: 'HIDDEN_FIELD',
              widgetType: 'HIDDEN_FIELDS',
              label: hf.name || 'hidden_param',
              defaultValue: hf.defaultValue ?? '',
              options: [],
              blockUuids: [block.uuid],
            });
          }
        });
      }
      if (block.type === 'CALCULATED_FIELDS' && Array.isArray(block.payload?.fields)) {
        block.payload.fields.forEach((cf) => {
          if (cf && cf.uuid) {
            pushUniqueField({
              uuid: cf.uuid,
              fieldCategory: 'CALCULATED_FIELD',
              widgetType: 'CALCULATED_FIELDS',
              valueDataType: cf.type || 'NUMBER',
              label: cf.name || 'calculated_var',
              initialValue: cf.initialValue ?? (cf.type === 'TEXT' ? '' : 0),
              options: [],
              blockUuids: [block.uuid],
            });
          }
        });
      }
    }
  });

  return fields;
}

export function reconcileQuestions(blocks, existingQuestions = []) {
  const byFieldUuid = new Map();
  const usedIds = new Set();

  if (Array.isArray(existingQuestions)) {
    existingQuestions.forEach((q) => {
      if (q && q.id) {
        usedIds.add(q.id);
        (q.fields || []).forEach((f) => {
          if (f && f.uuid) byFieldUuid.set(f.uuid, q.id);
        });
      }
    });
  }

  const refFields = listReferenceableFields(blocks);
  return refFields.map((field) => {
    let qId = byFieldUuid.get(field.uuid);
    if (!qId) {
      do {
        qId = createShortId(6);
      } while (usedIds.has(qId));
      usedIds.add(qId);
    }
    return {
      id: qId,
      type: field.widgetType,
      fieldCategory: field.fieldCategory,
      title: field.label,
      fields: [{ uuid: field.uuid }],
    };
  });
}

function isEmptyValue(val) {
  if (val === null || val === undefined) return true;
  if (typeof val === 'string') return val.trim().length === 0;
  if (Array.isArray(val)) {
    if (val.length === 0) return true;
    // For REPEATABLE_TABLE array of row objects, check if every cell across all rows is empty
    if (val.every((item) => item && typeof item === 'object' && !Array.isArray(item))) {
      return val.every((row) => Object.values(row).every((cell) => String(cell ?? '').trim() === ''));
    }
    return false;
  }
  if (typeof val === 'object') return Object.keys(val).length === 0;
  return false;
}

function toArray(val) {
  if (Array.isArray(val)) return val.map((v) => String(v));
  if (isEmptyValue(val)) return [];
  if (typeof val === 'string' && val.includes(',')) {
    return val.split(',').map((s) => s.trim()).filter(Boolean);
  }
  return [String(val)];
}

function toNumber(val) {
  if (typeof val === 'number') return Number.isFinite(val) ? val : NaN;
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val);
    return Number.isFinite(n) ? n : NaN;
  }
  return NaN;
}

export function evaluateSingleCondition(cond, getValueByFieldUuid) {
  if (!cond || !cond.fieldUuid) return false;
  const left = getValueByFieldUuid(cond.fieldUuid);
  const op = cond.operator || 'IS';

  if (op === 'IS_EMPTY') return isEmptyValue(left);
  if (op === 'IS_NOT_EMPTY') return !isEmptyValue(left);

  const right =
    cond.valueType === 'FIELD_REFERENCE' && cond.referenceFieldUuid
      ? getValueByFieldUuid(cond.referenceFieldUuid)
      : cond.value;

  const leftStr = isEmptyValue(left) ? '' : String(left).trim();
  const rightStr = isEmptyValue(right) ? '' : String(right).trim();
  const leftLower = leftStr.toLowerCase();
  const rightLower = rightStr.toLowerCase();

  switch (op) {
    case 'IS':
      if (Array.isArray(left)) return left.map((x) => String(x).toLowerCase()).includes(rightLower);
      return leftLower === rightLower;
    case 'IS_NOT':
      if (Array.isArray(left)) return !left.map((x) => String(x).toLowerCase()).includes(rightLower);
      return leftLower !== rightLower;
    case 'IS_ANY_OF': {
      const targetSet = new Set(toArray(right).map((x) => x.toLowerCase()));
      const leftArr = Array.isArray(left) ? left.map((x) => String(x).toLowerCase()) : [leftLower];
      return leftArr.some((item) => item !== '' && targetSet.has(item));
    }
    case 'IS_NOT_ANY_OF': {
      const targetSet = new Set(toArray(right).map((x) => x.toLowerCase()));
      const leftArr = Array.isArray(left) ? left.map((x) => String(x).toLowerCase()) : [leftLower];
      return !leftArr.some((item) => item !== '' && targetSet.has(item));
    }
    case 'IS_EVERY_OF': {
      const targets = toArray(right).map((x) => x.toLowerCase());
      if (targets.length === 0) return false;
      const leftSet = new Set((Array.isArray(left) ? left : toArray(left)).map((x) => String(x).toLowerCase()));
      return targets.every((t) => leftSet.has(t));
    }
    case 'CONTAINS':
      if (Array.isArray(left)) {
        return left.some(
          (item) =>
            String(item).toLowerCase() === rightLower ||
            String(item).toLowerCase().includes(rightLower)
        );
      }
      return rightLower !== '' && leftLower.includes(rightLower);
    case 'DOES_NOT_CONTAIN':
      if (Array.isArray(left)) {
        return !left.some(
          (item) =>
            String(item).toLowerCase() === rightLower ||
            String(item).toLowerCase().includes(rightLower)
        );
      }
      return rightLower === '' ? true : !leftLower.includes(rightLower);
    case 'STARTS_WITH':
      return rightLower !== '' && leftLower.startsWith(rightLower);
    case 'DOES_NOT_START_WITH':
      return rightLower === '' ? true : !leftLower.startsWith(rightLower);
    case 'ENDS_WITH':
      return rightLower !== '' && leftLower.endsWith(rightLower);
    case 'DOES_NOT_END_WITH':
      return rightLower === '' ? true : !leftLower.endsWith(rightLower);
    case 'EQUAL': {
      const ln = toNumber(left);
      const rn = toNumber(right);
      if (!Number.isNaN(ln) && !Number.isNaN(rn)) return ln === rn;
      return leftLower === rightLower;
    }
    case 'NOT_EQUAL': {
      const ln = toNumber(left);
      const rn = toNumber(right);
      if (!Number.isNaN(ln) && !Number.isNaN(rn)) return ln !== rn;
      return leftLower !== rightLower;
    }
    case 'GREATER_THAN': {
      const ln = toNumber(left);
      const rn = toNumber(right);
      return !Number.isNaN(ln) && !Number.isNaN(rn) && ln > rn;
    }
    case 'LESS_THAN': {
      const ln = toNumber(left);
      const rn = toNumber(right);
      return !Number.isNaN(ln) && !Number.isNaN(rn) && ln < rn;
    }
    case 'GREATER_OR_EQUAL_THAN': {
      const ln = toNumber(left);
      const rn = toNumber(right);
      return !Number.isNaN(ln) && !Number.isNaN(rn) && ln >= rn;
    }
    case 'LESS_OR_EQUAL_THAN': {
      const ln = toNumber(left);
      const rn = toNumber(right);
      return !Number.isNaN(ln) && !Number.isNaN(rn) && ln <= rn;
    }
    case 'IS_BEFORE':
      return Boolean(leftStr && rightStr && leftStr < rightStr);
    case 'IS_AFTER':
      return Boolean(leftStr && rightStr && leftStr > rightStr);
    default:
      return false;
  }
}

export function evaluateConditionTree(node, getValueByFieldUuid) {
  if (!node) return false;
  if (node.kind === 'SINGLE' || (!node.conditions && node.fieldUuid !== undefined)) {
    return evaluateSingleCondition(node, getValueByFieldUuid);
  }
  const children = Array.isArray(node.conditions) ? node.conditions : [];
  if (children.length === 0) return false;
  const combinator = node.logicalOperator === 'OR' ? 'OR' : 'AND';
  if (combinator === 'OR') {
    return children.some((child) => evaluateConditionTree(child, getValueByFieldUuid));
  }
  return children.every((child) => evaluateConditionTree(child, getValueByFieldUuid));
}

export function resolveTextWithMentions(rawText, mentions = [], getValueByFieldUuid, metadata = {}) {
  if (!rawText || typeof rawText !== 'string') return '';
  let resolved = rawText;

  if (Array.isArray(mentions) && mentions.length > 0) {
    mentions.forEach((m) => {
      if (!m) return;
      const token = m.token || `@${m.label}`;
      let replacement = '';
      if (m.fieldType === 'UTILITY' || m.uuid === 'utility::today()') {
        const d = new Date(metadata.now || Date.now());
        const offsetDays = Number(m.duration?.days || 0);
        if (Number.isFinite(offsetDays) && offsetDays !== 0) d.setDate(d.getDate() + offsetDays);
        replacement = d.toISOString().slice(0, 10);
      } else if (m.fieldType === 'METADATA') {
        replacement = String(metadata[m.key || 'formTitle'] ?? m.defaultValue ?? '');
      } else if (m.uuid) {
        const val = getValueByFieldUuid(m.uuid);
        if (!isEmptyValue(val)) {
          replacement = Array.isArray(val) ? val.join(', ') : String(val);
        } else {
          replacement = m.defaultValue !== undefined && m.defaultValue !== '' ? String(m.defaultValue) : '';
        }
      }
      if (token && resolved.includes(token)) {
        resolved = resolved.split(token).join(replacement);
      }
    });
  }

  resolved = resolved.replace(/\{\{@([^}|]+)(?:\|([^}]*))?\}\}/g, (_, rawRef, fallback = '') => {
    const key = rawRef.trim();
    if (key === 'today') {
      return new Date(metadata.now || Date.now()).toISOString().slice(0, 10);
    }
    const val = getValueByFieldUuid(key);
    if (!isEmptyValue(val)) {
      return Array.isArray(val) ? val.join(', ') : String(val);
    }
    return fallback;
  });

  return resolved;
}

export function layoutUnitsIntoRows(visibleUnits) {
  const rows = [];
  const seenRowIds = new Set();
  const makeUniqueRowId = (baseId) => {
    const base = String(baseId || createUuid());
    if (!seenRowIds.has(base)) {
      seenRowIds.add(base);
      return base;
    }
    let suffix = 2;
    while (seenRowIds.has(`${base}__${suffix}`)) suffix += 1;
    const unique = `${base}__${suffix}`;
    seenRowIds.add(unique);
    return unique;
  };
  let i = 0;

  while (i < visibleUnits.length) {
    const unit = visibleUnits[i];
    const colListId = unit.columnListUuid;
    if (!colListId) {
      rows.push({
        rowId: makeUniqueRowId(unit.unitId),
        isMultiColumn: false,
        columns: [{ columnId: unit.unitId, ratio: 100, units: [unit] }],
      });
      i += 1;
      continue;
    }

    const rowUnits = [];
    let j = i;
    while (j < visibleUnits.length && visibleUnits[j].columnListUuid === colListId) {
      rowUnits.push(visibleUnits[j]);
      j += 1;
    }

    const colMap = new Map();
    const columns = [];
    rowUnits.forEach((ru) => {
      const cId = ru.columnUuid || ru.unitId;
      if (!colMap.has(cId)) {
        const colObj = { columnId: cId, ratio: Number(ru.columnRatio) || 50, units: [] };
        colMap.set(cId, colObj);
        columns.push(colObj);
      }
      colMap.get(cId).units.push(ru);
    });

    const sum = columns.reduce((acc, c) => acc + (c.ratio > 0 ? c.ratio : 50), 0);
    if (sum > 0 && Math.abs(sum - 100) > 1) {
      columns.forEach((c) => {
        c.ratio = Math.round((c.ratio / sum) * 100);
      });
    }

    rows.push({
      rowId: makeUniqueRowId(colListId),
      isMultiColumn: columns.length > 1,
      columns,
    });
    i = j;
  }

  return rows;
}

export function deriveRuntimeState(rawBlocks, answers = {}, queryParams = {}, metadata = {}) {
  const blocks = normalizeBlockStream(rawBlocks);
  const units = buildWidgetUnits(blocks);
  const refFields = listReferenceableFields(blocks);

  const hiddenValues = {};
  const hiddenNameMap = {};
  blocks.forEach((b) => {
    if (b.type === 'HIDDEN_FIELDS' && Array.isArray(b.payload?.fields)) {
      b.payload.fields.forEach((hf) => {
        if (!hf || !hf.uuid) return;
        const paramName = (hf.name || '').trim();
        const fromQuery =
          paramName && queryParams && queryParams[paramName] !== undefined && queryParams[paramName] !== ''
            ? String(queryParams[paramName])
            : String(hf.defaultValue ?? '');
        hiddenValues[hf.uuid] = fromQuery;
        hiddenNameMap[paramName || hf.uuid] = fromQuery;
      });
    }
  });

  const calculatedValues = {};
  const calculatedTypes = {};
  const calculatedNames = {};
  blocks.forEach((b) => {
    if (b.type === 'CALCULATED_FIELDS' && Array.isArray(b.payload?.fields)) {
      b.payload.fields.forEach((cf) => {
        if (!cf || !cf.uuid) return;
        const dtype = cf.type === 'TEXT' ? 'TEXT' : 'NUMBER';
        calculatedTypes[cf.uuid] = dtype;
        calculatedNames[cf.uuid] = cf.name || cf.uuid;
        calculatedValues[cf.uuid] =
          dtype === 'TEXT'
            ? String(cf.initialValue ?? '')
            : Number.isFinite(Number(cf.initialValue))
            ? Number(cf.initialValue)
            : 0;
      });
    }
  });

  const unitVisibility = new Map();
  const unitRequired = new Map();
  const blockToUnitId = new Map();

  units.forEach((u) => {
    u.allBlockUuids.forEach((bUuid) => blockToUnitId.set(bUuid, u.unitId));
    blockToUnitId.set(u.groupUuid, u.unitId);
    blockToUnitId.set(u.unitId, u.unitId);

    const hiddenByDefault =
      Boolean(u.titleBlock?.payload?.isHidden) ||
      u.blocks.every((b) => Boolean(b.payload?.isHidden));
    unitVisibility.set(u.unitId, !hiddenByDefault);

    const requiredByDefault = u.blocks.some((b) => Boolean(b.payload?.isRequired));
    unitRequired.set(u.unitId, requiredByDefault);
  });

  // Auto-hide units targeted by SHOW_BLOCKS (unless also targeted by HIDE_BLOCKS)
  // so creating a "When X -> Show block Y" rule works immediately without manual "Hide by default".
  const shownByRuleUnitIds = new Set();
  const hiddenByRuleUnitIds = new Set();
  blocks.forEach((block) => {
    if (block.type !== 'CONDITIONAL_LOGIC') return;
    const actions = Array.isArray(block.payload?.actions) ? block.payload.actions : [];
    actions.forEach((action) => {
      if (!action) return;
      if (action.type === 'SHOW_BLOCKS') {
        (action.showBlocks || []).forEach((targetId) => {
          const uId = blockToUnitId.get(targetId) || targetId;
          if (unitVisibility.has(uId)) shownByRuleUnitIds.add(uId);
        });
      } else if (action.type === 'HIDE_BLOCKS') {
        (action.hideBlocks || []).forEach((targetId) => {
          const uId = blockToUnitId.get(targetId) || targetId;
          if (unitVisibility.has(uId)) hiddenByRuleUnitIds.add(uId);
        });
      }
    });
  });
  shownByRuleUnitIds.forEach((uId) => {
    if (!hiddenByRuleUnitIds.has(uId)) {
      unitVisibility.set(uId, false);
    }
  });

  const labelToUuid = new Map();
  refFields.forEach((f) => {
    labelToUuid.set(f.label.toLowerCase(), f.uuid);
  });

  const getValueByFieldUuid = (idOrLabel) => {
    if (!idOrLabel) return '';
    const uuid =
      Object.prototype.hasOwnProperty.call(answers, idOrLabel) ||
      Object.prototype.hasOwnProperty.call(calculatedValues, idOrLabel) ||
      Object.prototype.hasOwnProperty.call(hiddenValues, idOrLabel)
        ? idOrLabel
        : labelToUuid.get(String(idOrLabel).toLowerCase()) || idOrLabel;

    if (Object.prototype.hasOwnProperty.call(calculatedValues, uuid)) return calculatedValues[uuid];
    if (Object.prototype.hasOwnProperty.call(hiddenValues, uuid)) return hiddenValues[uuid];
    return Object.prototype.hasOwnProperty.call(answers, uuid) ? answers[uuid] : undefined;
  };

  const rawPages = [];
  let currentSlice = [];
  units.forEach((u) => {
    if (u.kind === 'PAGE_BREAK') {
      rawPages.push({
        breakUnit: u,
        isThankYouPage: Boolean(u.blocks[0]?.payload?.isThankYouPage),
        buttonLabel: u.blocks[0]?.payload?.button?.label || 'Next',
        units: currentSlice,
      });
      currentSlice = [];
    } else {
      currentSlice.push(u);
    }
  });
  if (currentSlice.length > 0 || rawPages.length === 0) {
    const lastBreak = rawPages[rawPages.length - 1];
    if (lastBreak && lastBreak.isThankYouPage) {
      rawPages.push({
        breakUnit: null,
        isThankYouPage: true,
        isTerminalThankYouScreen: true,
        buttonLabel: 'Done',
        units: currentSlice,
      });
      lastBreak.isThankYouPage = false;
      lastBreak.leadsToThankYou = true;
    } else {
      rawPages.push({
        breakUnit: null,
        isThankYouPage: false,
        buttonLabel: 'Submit',
        units: currentSlice,
      });
    }
  }

  const logicPageIndex = new Map();
  rawPages.forEach((pg, pIdx) => {
    pg.units.forEach((u) => {
      if (u.widgetType === 'CONDITIONAL_LOGIC') {
        logicPageIndex.set(u.blocks[0].uuid, pIdx);
      }
    });
  });

  let completionDisabled = false;
  const pageJumpTargets = new Map();
  const matchedRuleUuids = [];

  blocks.forEach((block) => {
    if (block.type !== 'CONDITIONAL_LOGIC') return;
    const matched = evaluateConditionTree(block.payload, getValueByFieldUuid);
    if (!matched) return;
    matchedRuleUuids.push(block.uuid);

    const actions = Array.isArray(block.payload?.actions) ? block.payload.actions : [];
    actions.forEach((action) => {
      if (!action || !action.type) return;
      switch (action.type) {
        case 'SHOW_BLOCKS':
          (action.showBlocks || []).forEach((targetId) => {
            const uId = blockToUnitId.get(targetId) || targetId;
            if (unitVisibility.has(uId)) unitVisibility.set(uId, true);
          });
          break;
        case 'HIDE_BLOCKS':
          (action.hideBlocks || []).forEach((targetId) => {
            const uId = blockToUnitId.get(targetId) || targetId;
            if (unitVisibility.has(uId)) unitVisibility.set(uId, false);
          });
          break;
        case 'REQUIRE_ANSWER': {
          const uId = blockToUnitId.get(action.requireAnswer) || action.requireAnswer;
          if (unitRequired.has(uId)) unitRequired.set(uId, true);
          break;
        }
        case 'HIDE_BUTTON_TO_DISABLE_COMPLETION':
          completionDisabled = true;
          break;
        case 'JUMP_TO_PAGE': {
          const pIdx = logicPageIndex.get(block.uuid) ?? 0;
          if (action.jumpToPage !== undefined && action.jumpToPage !== '') {
            pageJumpTargets.set(pIdx, action.jumpToPage);
          }
          break;
        }
        case 'CALCULATE': {
          const targetField = action.field;
          if (!targetField || !Object.prototype.hasOwnProperty.call(calculatedValues, targetField)) break;
          const rawOperand =
            action.valueType === 'FIELD_REFERENCE' && action.referenceFieldUuid
              ? getValueByFieldUuid(action.referenceFieldUuid)
              : action.value;
          const dtype = calculatedTypes[targetField] || 'NUMBER';
          const op = action.operator || 'ASSIGNMENT';

          if (dtype === 'TEXT') {
            const rhs = isEmptyValue(rawOperand) ? '' : String(rawOperand);
            if (op === 'ADDITION') calculatedValues[targetField] = `${calculatedValues[targetField]}${rhs}`;
            else if (op === 'ASSIGNMENT') calculatedValues[targetField] = rhs;
          } else {
            const currentNum = Number(calculatedValues[targetField]) || 0;
            const rhsNum = toNumber(rawOperand);
            const safeRhs = Number.isNaN(rhsNum) ? 0 : rhsNum;
            if (op === 'ADDITION') calculatedValues[targetField] = currentNum + safeRhs;
            else if (op === 'SUBTRACTION') calculatedValues[targetField] = currentNum - safeRhs;
            else if (op === 'MULTIPLICATION') calculatedValues[targetField] = currentNum * safeRhs;
            else if (op === 'DIVISION') {
              calculatedValues[targetField] =
                safeRhs !== 0 ? Number((currentNum / safeRhs).toFixed(4)) : currentNum;
            } else if (op === 'ASSIGNMENT') calculatedValues[targetField] = safeRhs;
          }
          break;
        }
        default:
          break;
      }
    });
  });

  const respondentPages = [];
  const thankYouPages = [];

  rawPages.forEach((pg, rawIdx) => {
    const decoratedUnits = pg.units
      .filter((u) => {
        if (
          u.widgetType === 'CONDITIONAL_LOGIC' ||
          u.widgetType === 'HIDDEN_FIELDS' ||
          u.widgetType === 'CALCULATED_FIELDS' ||
          u.widgetType === 'CAPTCHA'
        ) {
          return false;
        }
        return unitVisibility.get(u.unitId) !== false;
      })
      .map((u) => ({
        ...u,
        isRequired: Boolean(unitRequired.get(u.unitId)),
        resolvedTitle: u.titleBlock
          ? resolveTextWithMentions(
              u.titleBlock.payload?.text || '',
              u.titleBlock.payload?.mentions,
              getValueByFieldUuid,
              metadata
            )
          : '',
        resolvedTitleRuns: u.titleBlock
          ? resolveRichRunsWithMentions(
              u.titleBlock.payload?.text || '',
              u.titleBlock.payload?.richRuns,
              u.titleBlock.payload?.mentions,
              resolveTextWithMentions,
              getValueByFieldUuid,
              metadata
            )
          : [],
        resolvedText:
          u.blocks[0] && typeof u.blocks[0].payload?.text === 'string'
            ? resolveTextWithMentions(
                u.blocks[0].payload.text,
                u.blocks[0].payload?.mentions,
                getValueByFieldUuid,
                metadata
              )
            : '',
        resolvedTextRuns:
          u.blocks[0] && typeof u.blocks[0].payload?.text === 'string'
            ? resolveRichRunsWithMentions(
                u.blocks[0].payload.text,
                u.blocks[0].payload?.richRuns,
                u.blocks[0].payload?.mentions,
                resolveTextWithMentions,
                getValueByFieldUuid,
                metadata
              )
            : [],
      }));

    const pageObj = {
      rawPageIndex: rawIdx,
      pageId: pg.breakUnit?.blocks[0]?.uuid || `page_${rawIdx}`,
      isThankYouPage: Boolean(pg.isThankYouPage),
      buttonLabel: pg.buttonLabel,
      units: decoratedUnits,
      rows: layoutUnitsIntoRows(decoratedUnits),
      jumpTarget: pageJumpTargets.get(rawIdx) ?? null,
    };

    if (pageObj.isThankYouPage) thankYouPages.push(pageObj);
    else respondentPages.push(pageObj);
  });

  if (respondentPages.length === 0) {
    respondentPages.push({
      rawPageIndex: 0,
      pageId: 'page_0',
      isThankYouPage: false,
      buttonLabel: 'Submit',
      units: [],
      rows: [],
      jumpTarget: null,
    });
  }

  const hasCaptcha = blocks.some((b) => b.type === 'CAPTCHA');

  return {
    blocks,
    units,
    refFields,
    respondentPages,
    thankYouPages,
    hiddenValues,
    hiddenNameMap,
    calculatedValues,
    calculatedNames,
    unitVisibility,
    unitRequired,
    completionDisabled,
    matchedRuleUuids,
    hasCaptcha,
    getValueByFieldUuid,
  };
}

export function resolveNextPageIndex(currentPageIndex, respondentPages, thankYouPages = []) {
  const currentPage = respondentPages[currentPageIndex];
  if (!currentPage) return { done: true, thankYouIndex: 0 };

  if (currentPage.jumpTarget !== null && currentPage.jumpTarget !== undefined) {
    const target = currentPage.jumpTarget;
    if (target === 'THANK_YOU') return { done: true, thankYouIndex: 0 };
    const asNum = Number(target);
    if (Number.isInteger(asNum) && asNum >= 0 && asNum < respondentPages.length) {
      return { done: false, nextPageIndex: asNum };
    }
    const byIdIdx = respondentPages.findIndex((p) => p.pageId === target);
    if (byIdIdx !== -1) return { done: false, nextPageIndex: byIdIdx };
    const tyIdx = thankYouPages.findIndex((p) => p.pageId === target);
    if (tyIdx !== -1) return { done: true, thankYouIndex: tyIdx };
  }

  if (currentPageIndex + 1 < respondentPages.length) {
    return { done: false, nextPageIndex: currentPageIndex + 1 };
  }
  return { done: true, thankYouIndex: 0 };
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SAFE_FILE_KEY_RE = /^uploads\/[a-zA-Z0-9_-]{3,40}\/[a-f0-9-]{36}\/[^/]+$/i;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_TIME_RE = /^\d{2}:\d{2}(:\d{2})?$/;

function isValidFileUploadEntry(entry) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
  if (typeof entry.key === 'string' && !SAFE_FILE_KEY_RE.test(entry.key)) return false;
  if (typeof entry.url === 'string') {
    try {
      const u = new URL(entry.url);
      if (u.protocol !== 'https:') return false;
    } catch {
      return false;
    }
  }
  return Boolean(entry.key || entry.name || entry.__isiformEncryptedFile === true);
}

export function evaluateFieldValidity(unit, rawValue) {
  const widgetType = unit.widgetType;
  const isRequired = Boolean(unit.isRequired);
  const isChoice =
    OPTION_BLOCK_TYPES.has(widgetType) ||
    widgetType === 'RESPONDENT_COUNTRY' ||
    widgetType === 'YES_NO';

  if (widgetType === 'MATRIX') {
    const rows = unit.blocks.filter((b) => b.type === 'MATRIX_ROW');
    const cols = unit.blocks
      .filter((b) => b.type === 'MATRIX_COLUMN')
      .map((c) => String(c.payload?.text || '').trim())
      .filter(Boolean);
    const valObj =
      rawValue && typeof rawValue === 'object' && !Array.isArray(rawValue) ? rawValue : {};
    const answeredAll = rows.every((r) => Boolean(valObj[r.uuid]));
    if (isRequired && !answeredAll) {
      return { valid: false, reason: 'EMPTY', message: 'Please select an option' };
    }
    if (cols.length > 0) {
      const colSet = new Set(cols);
      for (const r of rows) {
        const chosen = valObj[r.uuid];
        if (chosen !== undefined && chosen !== null && chosen !== '' && !colSet.has(String(chosen))) {
          return { valid: false, reason: 'FORMAT', message: 'Please select a valid matrix column' };
        }
      }
    }
    return { valid: true, reason: null, message: '' };
  }

  if (widgetType === 'REPEATABLE_TABLE') {
    const minRows = Math.max(1, Number(unit.blocks[0]?.payload?.minRows || 1));
    const rows = Array.isArray(rawValue) ? rawValue : [];
    const filledRows = rows.filter(
      (r) => r && typeof r === 'object' && Object.values(r).some((v) => String(v ?? '').trim() !== '')
    );
    if (isRequired && filledRows.length < minRows) {
      return {
        valid: false,
        reason: 'EMPTY',
        message: minRows > 1 ? `Please complete at least ${minRows} rows` : 'Please enter a value',
      };
    }
    return { valid: true, reason: null, message: '' };
  }

  const empty = isEmptyValue(rawValue);
  if (empty) {
    if (isRequired) {
      return {
        valid: false,
        reason: 'EMPTY',
        message: isChoice ? 'Please select an option' : 'Please enter a value',
      };
    }
    return { valid: true, reason: null, message: '' };
  }

  if (widgetType === 'INPUT_EMAIL') {
    const str = String(rawValue).trim();
    if (str.length > 254 || !EMAIL_REGEX.test(str)) {
      return { valid: false, reason: 'FORMAT', message: 'Please enter a valid email' };
    }
  } else if (widgetType === 'INPUT_LINK') {
    const str = String(rawValue).trim();
    if (str.length > 2048) {
      return { valid: false, reason: 'FORMAT', message: 'Please enter a valid URL' };
    }
    try {
      const u = new URL(str);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') {
        return { valid: false, reason: 'FORMAT', message: 'Please enter a valid URL' };
      }
    } catch {
      return { valid: false, reason: 'FORMAT', message: 'Please enter a valid URL' };
    }
  } else if (widgetType === 'INPUT_PHONE_NUMBER') {
    const str = String(rawValue).trim();
    const digitsOnly = str.replace(/\D/g, '');
    if (str.length > 64 || !/^[+\d\s\-().]+$/.test(str) || digitsOnly.length < 6 || digitsOnly.length > 16) {
      return { valid: false, reason: 'FORMAT', message: 'Please enter a valid phone number' };
    }
  } else if (widgetType === 'INPUT_NUMBER') {
    const n = toNumber(rawValue);
    if (Number.isNaN(n)) {
      return { valid: false, reason: 'FORMAT', message: 'Please enter a valid number' };
    }
    const payload = unit.blocks?.[0]?.payload || {};
    if (payload.min !== undefined && payload.min !== '' && n < Number(payload.min)) {
      return { valid: false, reason: 'FORMAT', message: `Value must be at least ${payload.min}` };
    }
    if (payload.max !== undefined && payload.max !== '' && n > Number(payload.max)) {
      return { valid: false, reason: 'FORMAT', message: `Value must be at most ${payload.max}` };
    }
  } else if (widgetType === 'LINEAR_SCALE') {
    const n = toNumber(rawValue);
    const payload = unit.blocks?.[0]?.payload || {};
    const min = Number.isFinite(Number(payload.min)) ? Number(payload.min) : 1;
    const max = Number.isFinite(Number(payload.max)) ? Number(payload.max) : 5;
    if (Number.isNaN(n) || n < min || n > max) {
      return { valid: false, reason: 'FORMAT', message: `Value must be between ${min} and ${max}` };
    }
  } else if (widgetType === 'RATING') {
    const n = toNumber(rawValue);
    const payload = unit.blocks?.[0]?.payload || {};
    const maxStars = Number.isFinite(Number(payload.maxStars)) ? Number(payload.maxStars) : 5;
    if (Number.isNaN(n) || !Number.isInteger(n) || n < 1 || n > maxStars) {
      return { valid: false, reason: 'FORMAT', message: `Rating must be between 1 and ${maxStars}` };
    }
  } else if (widgetType === 'YES_NO') {
    const payload = unit.blocks?.[0]?.payload || {};
    const yesLabel = String(payload.yesLabel || 'Yes');
    const noLabel = String(payload.noLabel || 'No');
    const allowed = new Set([yesLabel, noLabel, 'Yes', 'No']);
    if (!allowed.has(String(rawValue))) {
      return { valid: false, reason: 'FORMAT', message: 'Please select a valid option' };
    }
  } else if (widgetType === 'MULTIPLE_CHOICE_OPTION' || widgetType === 'DROPDOWN_OPTION') {
    const optionTexts = (unit.blocks || [])
      .filter((b) => b.type === widgetType)
      .map((b) => String(b.payload?.text || '').trim())
      .filter(Boolean);
    const hasOther = (unit.blocks || []).some((b) => b.payload?.isOtherOption === true);
    if (optionTexts.length > 0 && !hasOther && !optionTexts.includes(String(rawValue).trim())) {
      return { valid: false, reason: 'FORMAT', message: 'Please select a valid option' };
    }
  } else if (
    widgetType === 'CHECKBOX' ||
    widgetType === 'MULTI_SELECT_OPTION' ||
    widgetType === 'RANKING_OPTION'
  ) {
    const optionTexts = (unit.blocks || [])
      .filter((b) => b.type === widgetType)
      .map((b) => String(b.payload?.text || '').trim())
      .filter(Boolean);
    const hasOther = (unit.blocks || []).some((b) => b.payload?.isOtherOption === true);
    if (optionTexts.length > 0 && !hasOther) {
      const optionSet = new Set(optionTexts);
      const selected = Array.isArray(rawValue) ? rawValue : [rawValue];
      if (selected.some((v) => !optionSet.has(String(v).trim()))) {
        return { valid: false, reason: 'FORMAT', message: 'Please select valid options' };
      }
    }
  } else if (widgetType === 'INPUT_DATE') {
    if (!ISO_DATE_RE.test(String(rawValue).trim())) {
      return { valid: false, reason: 'FORMAT', message: 'Please enter a valid date (YYYY-MM-DD)' };
    }
  } else if (widgetType === 'INPUT_TIME') {
    if (!ISO_TIME_RE.test(String(rawValue).trim())) {
      return { valid: false, reason: 'FORMAT', message: 'Please enter a valid time (HH:MM)' };
    }
  } else if (widgetType === 'FILE_UPLOAD') {
    const entries = Array.isArray(rawValue) ? rawValue : [rawValue];
    if (entries.length === 0 || !entries.every(isValidFileUploadEntry)) {
      return { valid: false, reason: 'FORMAT', message: 'Invalid file upload attachment' };
    }
  }

  return { valid: true, reason: null, message: '' };
}

function isDisallowedEmbedHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (
    h === 'isiform.dev' ||
    h.endsWith('.isiform.dev') ||
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h === '127.0.0.1' ||
    h === '0.0.0.0' ||
    h === '::1' ||
    h.startsWith('127.') ||
    h.startsWith('10.') ||
    h.startsWith('192.168.') ||
    h.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(h) ||
    h.startsWith('fe80:') ||
    h.startsWith('fc') ||
    h.startsWith('fd')
  ) {
    return true;
  }
  return false;
}

export function parseEmbedMedia(rawUrl, blockType = 'EMBED') {
  const url = String(rawUrl || '').trim();
  if (!url) return null;
  if (
    blockType === 'IMAGE' &&
    ((url.startsWith('/') && !url.startsWith('//')) ||
      /^data:image\/(png|jpe?g|gif|webp|avif);base64,/i.test(url))
  ) {
    return { kind: 'image', src: url };
  }
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.username || parsed.password) return null;

  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
  const pathname = parsed.pathname || '';

  if (blockType === 'IMAGE') {
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return { kind: 'image', src: parsed.toString() };
  }

  if (blockType === 'EMBED_AUDIO') {
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (isDisallowedEmbedHost(parsed.hostname)) return null;
    return { kind: 'audio', src: parsed.toString() };
  }

  // EMBED and EMBED_VIDEO require HTTPS and cannot target same-origin or internal/private hosts
  if (parsed.protocol !== 'https:') return null;
  if (isDisallowedEmbedHost(parsed.hostname)) return null;

  if (blockType === 'EMBED_VIDEO') {
    // Direct video file
    if (/\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(pathname)) {
      return { kind: 'video', src: parsed.toString() };
    }
    // YouTube watch / shorts / embed / youtu.be
    if (host === 'youtube.com' || host === 'm.youtube.com') {
      if (pathname === '/watch' && parsed.searchParams.get('v')) {
        return { kind: 'iframe', src: `https://www.youtube.com/embed/${encodeURIComponent(parsed.searchParams.get('v'))}` };
      }
      const shortsMatch = pathname.match(/^\/shorts\/([a-zA-Z0-9_-]+)/);
      if (shortsMatch) {
        return { kind: 'iframe', src: `https://www.youtube.com/embed/${encodeURIComponent(shortsMatch[1])}` };
      }
      const embedMatch = pathname.match(/^\/embed\/([a-zA-Z0-9_-]+)/);
      if (embedMatch) {
        return { kind: 'iframe', src: `https://www.youtube.com/embed/${encodeURIComponent(embedMatch[1])}` };
      }
    }
    if (host === 'youtu.be') {
      const id = pathname.replace(/^\//, '').split('/')[0];
      if (id) return { kind: 'iframe', src: `https://www.youtube.com/embed/${encodeURIComponent(id)}` };
    }
    // Vimeo
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const m = pathname.match(/^\/(?:video\/)?(\d+)/);
      if (m) return { kind: 'iframe', src: `https://player.vimeo.com/video/${m[1]}` };
    }
    // Loom
    if (host === 'loom.com') {
      const m = pathname.match(/^\/(?:share|embed)\/([a-zA-Z0-9]+)/);
      if (m) return { kind: 'iframe', src: `https://www.loom.com/embed/${m[1]}` };
    }
    // Restrict EMBED_VIDEO iframes strictly to allowlisted video providers
    return null;
  }

  return { kind: 'iframe', src: parsed.toString() };
}

export function transitionFieldValidationState(currentState = 'IDLE', eventType, unit, value) {
  const check = evaluateFieldValidity(unit, value);

  if (eventType === 'SUBMIT') {
    if (check.valid) return { state: 'IDLE', message: '' };
    return {
      state: check.reason === 'EMPTY' ? 'ERROR_EMPTY' : 'ERROR_FORMAT',
      message: check.message,
    };
  }

  if (currentState === 'IDLE') return { state: 'IDLE', message: '' };

  if (currentState === 'ERROR_EMPTY') {
    if (check.valid) return { state: 'IDLE', message: '' };
    if (eventType === 'INPUT') {
      const isChoice =
        OPTION_BLOCK_TYPES.has(unit.widgetType) ||
        unit.widgetType === 'RESPONDENT_COUNTRY' ||
        unit.widgetType === 'YES_NO';
      return {
        state: 'ERROR_EMPTY',
        message: isChoice ? 'Please select an option' : 'Please enter a value',
      };
    }
    if (eventType === 'BLUR') {
      if (check.reason === 'FORMAT') return { state: 'ERROR_FORMAT', message: check.message };
      return { state: 'ERROR_EMPTY', message: check.message };
    }
  }

  if (currentState === 'ERROR_FORMAT') {
    if (check.valid) return { state: 'IDLE', message: '' };
    if (eventType === 'INPUT') {
      if (check.reason === 'FORMAT') return { state: 'ERROR_FORMAT', message: check.message };
      return { state: 'ERROR_FORMAT', message: 'Please enter a valid value' };
    }
    if (eventType === 'BLUR') {
      if (check.reason === 'EMPTY') return { state: 'ERROR_EMPTY', message: check.message };
      return { state: 'ERROR_FORMAT', message: check.message };
    }
  }

  return { state: 'IDLE', message: '' };
}

export function buildAndVerifySubmission({
  blocks,
  questions = [],
  answers = {},
  queryParams = {},
  metadata = {},
}) {
  const runtime = deriveRuntimeState(blocks, answers, queryParams, metadata);

  if (runtime.completionDisabled) {
    return {
      valid: false,
      errors: [{ fieldUuid: '_form', message: 'Completion is disabled for the selected answers.' }],
    };
  }

  const visitedPageIndices = [];
  const seen = new Set();
  let pageCursor = 0;
  while (pageCursor >= 0 && pageCursor < runtime.respondentPages.length && !seen.has(pageCursor)) {
    seen.add(pageCursor);
    visitedPageIndices.push(pageCursor);
    const step = resolveNextPageIndex(pageCursor, runtime.respondentPages, runtime.thankYouPages);
    if (step.done) break;
    pageCursor = step.nextPageIndex;
  }

  const reachableVisibleUnitIds = new Set();
  const validationErrors = [];

  visitedPageIndices.forEach((pIdx) => {
    const page = runtime.respondentPages[pIdx];
    page.units.forEach((unit) => {
      if (unit.kind === 'QUESTION_WIDGET' || unit.kind === 'INPUT_WIDGET') {
        reachableVisibleUnitIds.add(unit.unitId);
        const check = evaluateFieldValidity(unit, answers[unit.groupUuid]);
        if (!check.valid) {
          validationErrors.push({
            fieldUuid: unit.groupUuid,
            title: unit.resolvedTitle || unit.widgetType,
            reason: check.reason,
            message: check.message,
          });
        }
      }
    });
  });

  if (validationErrors.length > 0) {
    return { valid: false, errors: validationErrors, runtime };
  }

  const reconciledQuestions = questions.length > 0 ? questions : reconcileQuestions(runtime.blocks);
  const questionByFieldUuid = new Map();
  reconciledQuestions.forEach((q) => {
    (q.fields || []).forEach((f) => {
      if (f && f.uuid) questionByFieldUuid.set(f.uuid, q);
    });
  });

  const responses = [];

  runtime.units.forEach((unit) => {
    if (unit.kind !== 'QUESTION_WIDGET' && unit.kind !== 'INPUT_WIDGET') return;
    if (!reachableVisibleUnitIds.has(unit.unitId)) return;

    const q = questionByFieldUuid.get(unit.groupUuid);
    const answerVal = answers[unit.groupUuid] ?? null;
    responses.push({
      id: createShortId(8),
      questionId: q?.id || unit.groupUuid.slice(0, 6),
      fieldUuid: unit.groupUuid,
      title: unit.titleBlock?.payload?.text || q?.title || unit.widgetType,
      type: unit.widgetType,
      fieldCategory: 'INPUT_FIELD',
      answer: answerVal,
    });
  });

  Object.entries(runtime.hiddenValues).forEach(([hfUuid, hfVal]) => {
    const q = questionByFieldUuid.get(hfUuid);
    responses.push({
      id: createShortId(8),
      questionId: q?.id || hfUuid.slice(0, 6),
      fieldUuid: hfUuid,
      title: q?.title || 'hidden_field',
      type: 'HIDDEN_FIELDS',
      fieldCategory: 'HIDDEN_FIELD',
      answer: hfVal,
    });
  });

  Object.entries(runtime.calculatedValues).forEach(([cfUuid, cfVal]) => {
    const q = questionByFieldUuid.get(cfUuid);
    responses.push({
      id: createShortId(8),
      questionId: q?.id || cfUuid.slice(0, 6),
      fieldUuid: cfUuid,
      title: q?.title || runtime.calculatedNames[cfUuid] || 'calculated_field',
      type: 'CALCULATED_FIELDS',
      fieldCategory: 'CALCULATED_FIELD',
      answer: cfVal,
    });
  });

  return {
    valid: true,
    responses,
    calculatedFields: runtime.calculatedValues,
    hiddenFields: runtime.hiddenNameMap,
    runtime,
  };
}

export const PETITION_MAX_GOAL = 1_000_000_000;
export const PETITION_DEFAULT_LABEL = 'signatures';

export function normalizePetitionSettings(rawSettings = {}) {
  const src = rawSettings && typeof rawSettings === 'object' ? rawSettings : {};
  const enabled = Boolean(src.petitionModeEnabled);
  const parsedGoal = Number(src.petitionGoal);
  const goal =
    Number.isFinite(parsedGoal) && parsedGoal > 0
      ? Math.min(PETITION_MAX_GOAL, Math.floor(parsedGoal))
      : 0;
  const rawLabel = typeof src.petitionLabel === 'string' ? src.petitionLabel : '';
  const cleanedLabel = rawLabel.replace(/\s+/g, ' ').trim().slice(0, 32);
  const label = cleanedLabel || PETITION_DEFAULT_LABEL;

  return {
    enabled,
    goal,
    isInfinity: goal === 0,
    label,
  };
}

export function computePetitionProgress(rawCount = 0, rawSettings = {}) {
  const cfg = normalizePetitionSettings(rawSettings);
  const parsedCount = Number(rawCount);
  const count =
    Number.isFinite(parsedCount) && parsedCount > 0 ? Math.floor(parsedCount) : 0;

  if (cfg.isInfinity) {
    return {
      enabled: cfg.enabled,
      count,
      goal: 0,
      isInfinity: true,
      label: cfg.label,
      percent: null,
      fillPercent: 100,
      goalReached: false,
      remaining: null,
      overGoalBy: 0,
    };
  }

  const rawPercent = (count / cfg.goal) * 100;
  const clampedPercent = Math.min(100, rawPercent);
  const percent =
    count === 0
      ? 0
      : clampedPercent < 1
      ? Math.round(clampedPercent * 10) / 10
      : Math.round(clampedPercent);
  const fillPercent = count === 0 ? 0 : Math.min(100, Math.max(3, rawPercent));
  const goalReached = count >= cfg.goal;
  const remaining = Math.max(0, cfg.goal - count);
  const overGoalBy = Math.max(0, count - cfg.goal);

  return {
    enabled: cfg.enabled,
    count,
    goal: cfg.goal,
    isInfinity: false,
    label: cfg.label,
    percent,
    fillPercent,
    goalReached,
    remaining,
    overGoalBy,
  };
}

export function resolveEffectiveSubmissionCount({ storedCount = 0, actualCount = null } = {}) {
  if (actualCount !== null && actualCount !== undefined && actualCount !== '') {
    const parsedActual = Number(actualCount);
    if (Number.isFinite(parsedActual) && parsedActual >= 0) {
      return Math.floor(parsedActual);
    }
  }
  const parsedStored = Number(storedCount);
  return Number.isFinite(parsedStored) && parsedStored > 0 ? Math.floor(parsedStored) : 0;
}

export function computeSubmissionCountAfterDelete({
  storedCount = 0,
  preTxStoredCount = null,
  actualCountBeforeDelete = null,
} = {}) {
  const current = resolveEffectiveSubmissionCount({ storedCount });
  const hasActual =
    actualCountBeforeDelete !== null &&
    actualCountBeforeDelete !== undefined &&
    actualCountBeforeDelete !== '' &&
    Number.isFinite(Number(actualCountBeforeDelete)) &&
    Number(actualCountBeforeDelete) >= 0;
  const hasPreTx =
    preTxStoredCount !== null &&
    preTxStoredCount !== undefined &&
    preTxStoredCount !== '' &&
    Number.isFinite(Number(preTxStoredCount));

  if (hasActual && hasPreTx) {
    const preStored = resolveEffectiveSubmissionCount({ storedCount: preTxStoredCount });
    const actualBefore = Math.floor(Number(actualCountBeforeDelete));
    if (preStored === current && actualBefore <= current) {
      return Math.max(0, actualBefore - 1);
    }
  }
  return Math.max(0, current - 1);
}


