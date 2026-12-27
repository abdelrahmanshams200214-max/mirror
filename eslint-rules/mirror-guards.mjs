const FORBIDDEN_CALC_IMPORTS = /^(react|react-dom|next|@supabase|dexie)(\/|$)/;
const BROWSER_GLOBALS = new Set([
  'window',
  'document',
  'localStorage',
  'sessionStorage',
  'navigator',
]);

const DOMAIN_MATH_OPS = new Set(['/', '*', '%', '**']);
const DOMAIN_IDENT_RE =
  /^(qty|quantity|amount|target|weekly|weight|points|score|pct|percent|ratio|rate|streak|consistency|deduction|remaining|quota|total|seconds|hours|minutes|days|stages|logs|entries|goal|action|week|available|expected|adjusted|achieved|sum|earned|required|negatives?|occ)/i;
const SAFE_LAYOUT_IDENT_RE =
  /^(i|j|k|idx|index|len|length|size|count|width|height|w|h|x|y|cx|cy|r|rx|ry|top|left|right|bottom|clientWidth|scrollWidth|innerWidth|offsetWidth|clientHeight|scrollHeight|col|cols|row|rows|colSpan|rowSpan|page|limit|offset|px|rem|em|gap|pad|padding|margin|radius|scale|zoom|step|ms|sec)$/i;
const SVG_GEOMETRY_ATTRS = new Set([
  'viewBox',
  'width',
  'height',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'd',
  'transform',
  'points',
  'strokeWidth',
  'strokeDasharray',
  'strokeDashoffset',
]);

const USER_VISIBLE_JSX_ATTRS = new Set([
  'placeholder',
  'title',
  'alt',
  'label',
  'aria-label',
  'aria-description',
]);
const HUMAN_LETTER_RE = /[\u0600-\u06FF]|[A-Za-z]/;

function isReferenceIdentifier(node) {
  const parent = node.parent;
  if (!parent) return true;
  if (
    parent.type === 'MemberExpression' &&
    parent.property === node &&
    !parent.computed
  ) {
    return false;
  }
  if (
    parent.type === 'Property' &&
    parent.key === node &&
    !parent.computed
  ) {
    return false;
  }
  if (
    (parent.type === 'VariableDeclarator' && parent.id === node) ||
    (parent.type === 'FunctionDeclaration' && parent.id === node) ||
    (parent.type === 'FunctionExpression' && parent.id === node) ||
    (parent.type === 'ClassDeclaration' && parent.id === node) ||
    parent.type === 'ImportSpecifier' ||
    parent.type === 'ImportDefaultSpecifier' ||
    parent.type === 'ImportNamespaceSpecifier' ||
    parent.type === 'TSTypeReference' ||
    parent.type === 'TSPropertySignature' ||
    parent.type === 'TSInterfaceDeclaration' ||
    parent.type === 'TSTypeAliasDeclaration'
  ) {
    return false;
  }
  if (
    (parent.type === 'FunctionDeclaration' ||
      parent.type === 'FunctionExpression' ||
      parent.type === 'ArrowFunctionExpression') &&
    parent.params.includes(node)
  ) {
    return false;
  }
  return true;
}

function collectIdentifiers(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (node.type === 'Identifier') {
    out.push(node.name);
    return out;
  }
  if (node.type === 'MemberExpression') {
    collectIdentifiers(node.object, out);
    if (!node.computed && node.property?.type === 'Identifier') {
      out.push(node.property.name);
    } else if (node.computed) {
      collectIdentifiers(node.property, out);
    }
    return out;
  }
  for (const key of Object.keys(node)) {
    if (key === 'parent' || key === 'loc' || key === 'range') continue;
    const child = node[key];
    if (Array.isArray(child)) {
      for (const item of child) {
        if (item && typeof item.type === 'string') {
          collectIdentifiers(item, out);
        }
      }
    } else if (child && typeof child.type === 'string') {
      collectIdentifiers(child, out);
    }
  }
  return out;
}

function getEnclosingJsxAttributeName(node) {
  let curr = node.parent;
  while (curr) {
    if (curr.type === 'JSXAttribute') {
      return curr.name?.type === 'JSXIdentifier' ? curr.name.name : null;
    }
    curr = curr.parent;
  }
  return null;
}

function isInsideDirectJsxChild(node) {
  let curr = node.parent;
  while (curr) {
    if (curr.type === 'JSXAttribute') return false;
    if (curr.type === 'JSXExpressionContainer') {
      return (
        curr.parent?.type === 'JSXElement' ||
        curr.parent?.type === 'JSXFragment'
      );
    }
    curr = curr.parent;
  }
  return false;
}

function isZeroTenArgs(args) {
  return (
    Array.isArray(args) &&
    args.length === 2 &&
    args[0]?.type === 'Literal' &&
    args[0].value === 0 &&
    args[1]?.type === 'Literal' &&
    args[1].value === 10
  );
}

function isToIsoStringCall(node) {
  return (
    node?.type === 'CallExpression' &&
    node.callee?.type === 'MemberExpression' &&
    !node.callee.computed &&
    node.callee.property?.type === 'Identifier' &&
    node.callee.property.name === 'toISOString'
  );
}

export const mirrorGuardsPlugin = {
  meta: {
    name: 'mirror',
    version: '1.0.0',
  },
  rules: {
    'calc-purity': {
      meta: {
        type: 'problem',
        docs: {
          description:
            'Keep lib/calc pure: forbid React/Next/Supabase/Dexie imports, wall-clock calls, and browser globals.',
        },
        schema: [],
      },
      create(context) {
        return {
          ImportDeclaration(node) {
            if (
              typeof node.source?.value === 'string' &&
              FORBIDDEN_CALC_IMPORTS.test(node.source.value)
            ) {
              context.report({
                node,
                message: `Forbidden import "${node.source.value}" in pure lib/calc module.`,
              });
            }
          },
          CallExpression(node) {
            if (
              node.callee.type === 'Identifier' &&
              node.callee.name === 'require' &&
              node.arguments[0]?.type === 'Literal' &&
              typeof node.arguments[0].value === 'string' &&
              FORBIDDEN_CALC_IMPORTS.test(node.arguments[0].value)
            ) {
              context.report({
                node,
                message: `Forbidden require("${node.arguments[0].value}") in pure lib/calc module.`,
              });
            }
            if (
              node.callee.type === 'Identifier' &&
              node.callee.name === 'fetch'
            ) {
              context.report({
                node,
                message: 'Network fetch() is forbidden in pure lib/calc module.',
              });
            }
            if (
              node.callee.type === 'MemberExpression' &&
              !node.callee.computed &&
              node.callee.object.type === 'Identifier' &&
              node.callee.property.type === 'Identifier' &&
              ((node.callee.object.name === 'Date' &&
                node.callee.property.name === 'now') ||
                (node.callee.object.name === 'performance' &&
                  node.callee.property.name === 'now'))
            ) {
              context.report({
                node,
                message: `Wall-clock call ${node.callee.object.name}.${node.callee.property.name}() is forbidden in pure lib/calc module.`,
              });
            }
          },
          NewExpression(node) {
            if (
              node.callee.type === 'Identifier' &&
              node.callee.name === 'Date' &&
              node.arguments.length === 0
            ) {
              context.report({
                node,
                message:
                  'Zero-argument new Date() reads wall clock and is forbidden in pure lib/calc module; pass explicit date/now.',
              });
            }
          },
          Identifier(node) {
            if (
              BROWSER_GLOBALS.has(node.name) &&
              isReferenceIdentifier(node)
            ) {
              context.report({
                node,
                message: `Browser global "${node.name}" is forbidden in pure lib/calc module.`,
              });
            }
          },
        };
      },
    },

    'no-domain-math-in-ui': {
      meta: {
        type: 'problem',
        docs: {
          description:
            'Forbid domain arithmetic (/, *, %, **, Math.*) inside app/ and components/; route all numbers through lib/calc.',
        },
        schema: [],
      },
      create(context) {
        function inspectMathNode(node, kindLabel) {
          const names = collectIdentifiers(node).filter((n) => n !== 'Math');
          const touchesDomain = names.some((name) => DOMAIN_IDENT_RE.test(name));
          if (touchesDomain) {
            context.report({
              node,
              message: `Domain ${kindLabel} is forbidden inside UI layers; move calculation to lib/calc.`,
            });
            return;
          }

          const attrName = getEnclosingJsxAttributeName(node);
          if (attrName === 'style' || (attrName && SVG_GEOMETRY_ATTRS.has(attrName))) {
            return;
          }

          const allLayoutNames =
            names.length > 0 &&
            names.every((name) => SAFE_LAYOUT_IDENT_RE.test(name));
          if (allLayoutNames && !isInsideDirectJsxChild(node)) {
            return;
          }

          context.report({
            node,
            message: `Arithmetic (${kindLabel}) inside UI layers is forbidden; move calculation to lib/calc.`,
          });
        }

        return {
          BinaryExpression(node) {
            if (!DOMAIN_MATH_OPS.has(node.operator)) return;
            inspectMathNode(node, `operator "${node.operator}"`);
          },
          CallExpression(node) {
            if (
              node.callee.type === 'MemberExpression' &&
              !node.callee.computed &&
              node.callee.object.type === 'Identifier' &&
              node.callee.object.name === 'Math'
            ) {
              const method =
                node.callee.property.type === 'Identifier'
                  ? node.callee.property.name
                  : '*';
              inspectMathNode(node, `Math.${method}()`);
            }
          },
        };
      },
    },

    'no-hardcoded-jsx-text': {
      meta: {
        type: 'problem',
        docs: {
          description:
            'Forbid hardcoded Arabic/Latin strings in JSX text and user-visible attributes; use lib/i18n messages.',
        },
        schema: [],
      },
      create(context) {
        return {
          JSXText(node) {
            const trimmed = node.value.trim();
            if (!trimmed) return;
            if (HUMAN_LETTER_RE.test(trimmed)) {
              context.report({
                node,
                message:
                  'Hardcoded JSX text is forbidden; move string to lib/i18n/ar.json and lib/i18n/en.json.',
              });
            }
          },
          JSXAttribute(node) {
            const attrName =
              node.name?.type === 'JSXIdentifier' ? node.name.name : null;
            if (!attrName || !USER_VISIBLE_JSX_ATTRS.has(attrName)) return;

            if (
              node.value?.type === 'Literal' &&
              typeof node.value.value === 'string' &&
              HUMAN_LETTER_RE.test(node.value.value)
            ) {
              context.report({
                node: node.value,
                message: `Hardcoded "${attrName}" text is forbidden; use translated i18n copy.`,
              });
            } else if (node.value?.type === 'JSXExpressionContainer') {
              const expr = node.value.expression;
              if (
                expr.type === 'Literal' &&
                typeof expr.value === 'string' &&
                HUMAN_LETTER_RE.test(expr.value)
              ) {
                context.report({
                  node: expr,
                  message: `Hardcoded "${attrName}" string expression is forbidden; use translated i18n copy.`,
                });
              } else if (
                expr.type === 'TemplateLiteral' &&
                expr.expressions.length === 0 &&
                expr.quasis.some((q) => HUMAN_LETTER_RE.test(q.value.raw))
              ) {
                context.report({
                  node: expr,
                  message: `Hardcoded "${attrName}" template literal is forbidden; use translated i18n copy.`,
                });
              }
            }
          },
          JSXExpressionContainer(node) {
            if (
              node.parent?.type !== 'JSXElement' &&
              node.parent?.type !== 'JSXFragment'
            ) {
              return;
            }
            const expr = node.expression;
            if (
              expr.type === 'Literal' &&
              typeof expr.value === 'string' &&
              HUMAN_LETTER_RE.test(expr.value)
            ) {
              context.report({
                node: expr,
                message:
                  'Hardcoded JSX string literal is forbidden; use lib/i18n translations.',
              });
            } else if (
              expr.type === 'TemplateLiteral' &&
              expr.expressions.length === 0 &&
              expr.quasis.some((q) => HUMAN_LETTER_RE.test(q.value.raw))
            ) {
              context.report({
                node: expr,
                message:
                  'Hardcoded JSX template literal is forbidden; use lib/i18n translations.',
              });
            }
          },
        };
      },
    },

    'security-guards': {
      meta: {
        type: 'problem',
        docs: {
          description:
            'Forbid dangerouslySetInnerHTML, eval, new Function, SUPABASE_SERVICE_ROLE_KEY in client code, UTC toISOString date slicing, and optional Math.min cap bans.',
        },
        schema: [
          {
            type: 'object',
            properties: {
              checkClientServiceKey: { type: 'boolean' },
              forbidMathMin: { type: 'boolean' },
            },
            additionalProperties: false,
          },
        ],
      },
      create(context) {
        const opts = context.options[0] ?? {};
        const checkClientServiceKey = opts.checkClientServiceKey !== false;
        const forbidMathMin = opts.forbidMathMin === true;

        return {
          JSXAttribute(node) {
            if (
              node.name?.type === 'JSXIdentifier' &&
              node.name.name === 'dangerouslySetInnerHTML'
            ) {
              context.report({
                node,
                message: 'dangerouslySetInnerHTML is strictly forbidden.',
              });
            }
          },
          CallExpression(node) {
            if (
              node.callee.type === 'Identifier' &&
              (node.callee.name === 'eval' || node.callee.name === 'Function')
            ) {
              context.report({
                node,
                message: `${node.callee.name}() is strictly forbidden.`,
              });
            }
            if (
              forbidMathMin &&
              node.callee.type === 'MemberExpression' &&
              !node.callee.computed &&
              node.callee.object.type === 'Identifier' &&
              node.callee.object.name === 'Math' &&
              node.callee.property.type === 'Identifier' &&
              node.callee.property.name === 'min'
            ) {
              context.report({
                node,
                message:
                  'Math.min() cap is strictly forbidden in points and goal ratio calculation paths (§7.2, §7.6).',
              });
            }
            if (
              node.callee.type === 'MemberExpression' &&
              !node.callee.computed &&
              node.callee.property.type === 'Identifier' &&
              isToIsoStringCall(node.callee.object)
            ) {
              const prop = node.callee.property.name;
              if (
                (prop === 'slice' || prop === 'substring') &&
                isZeroTenArgs(node.arguments)
              ) {
                context.report({
                  node,
                  message:
                    'toISOString().slice(0, 10) is forbidden for local dates; use lib/calc/date.ts with explicit IANA timezone.',
                });
              }
              if (
                prop === 'split' &&
                node.arguments[0]?.type === 'Literal' &&
                node.arguments[0].value === 'T'
              ) {
                context.report({
                  node,
                  message:
                    'toISOString().split("T") is forbidden for local dates; use lib/calc/date.ts with explicit IANA timezone.',
                });
              }
            }
          },
          NewExpression(node) {
            if (
              node.callee.type === 'Identifier' &&
              node.callee.name === 'Function'
            ) {
              context.report({
                node,
                message: 'new Function() is strictly forbidden.',
              });
            }
          },
          Identifier(node) {
            if (
              checkClientServiceKey &&
              node.name === 'SUPABASE_SERVICE_ROLE_KEY'
            ) {
              context.report({
                node,
                message:
                  'SUPABASE_SERVICE_ROLE_KEY must never appear in application or client code.',
              });
            }
          },
          Literal(node) {
            if (
              checkClientServiceKey &&
              typeof node.value === 'string' &&
              node.value.includes('SUPABASE_SERVICE_ROLE_KEY')
            ) {
              context.report({
                node,
                message:
                  'SUPABASE_SERVICE_ROLE_KEY must never appear in application or client code.',
              });
            }
          },
        };
      },
    },
  },
};

export default mirrorGuardsPlugin;
