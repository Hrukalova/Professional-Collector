import {
  BorderStyle, Document, LineRuleType, Packer, Paragraph, Table, TableCell, TableLayoutType, TableRow,
  TextRun, VerticalAlign, WidthType,
} from 'docx';
import { resumeHeadings, validateResumeExport } from './resume-history.js';
import { safeXmlText } from './form-validation.js';

const PAGE_WIDTH = 11906;
const PAGE_HEIGHT = 16838;
const MARGIN = 655;
const CONTENT_WIDTH = PAGE_WIDTH - 2 * MARGIN;
const noBorder = { style: BorderStyle.NONE };
const borders = Object.fromEntries(['top', 'bottom', 'left', 'right', 'insideHorizontal', 'insideVertical']
  .map(side => [side, noBorder]));
const serif = { font: 'Georgia', size: 22, color: '20252F' };
const small = { font: 'Arial', size: 18, color: '495465' };

function paragraph(text, style = serif, options = {}) {
  return new Paragraph({
    ...options,
    spacing: { before: 0, after: 0, line: 335, lineRule: LineRuleType.AT_LEAST, ...options.spacing },
    children: safeXmlText(text).split(/\r\n|\r|\n/).map((line, index) => new TextRun({ ...style, text: line, break: index ? 1 : 0 })),
  });
}

function columns(left, right, { ratio, gap, underline = false }) {
  const leftWidth = Math.round((CONTENT_WIDTH - gap) * ratio);
  const widths = [leftWidth, gap, CONTENT_WIDTH - leftWidth - gap];
  const cell = (children, index) => new TableCell({
    width: { size: widths[index], type: WidthType.DXA },
    margins: { top: 0, bottom: underline ? 210 : 0, left: 0, right: 0 },
    verticalAlign: VerticalAlign.TOP,
    borders: underline ? { bottom: { style: BorderStyle.SINGLE, size: 5, color: 'B9C4D1' } } : undefined,
    children: children.length ? children : [paragraph('')],
  });
  return new Table({
    width: { size: CONTENT_WIDTH, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    columnWidths: widths,
    borders,
    rows: [new TableRow({
      children: [cell(left, 0), cell([], 1), cell(right, 2)],
      cantSplit: underline,
    })],
  });
}

function heading(title) {
  return paragraph(title.toUpperCase(), { ...small, color: '28557C', bold: true }, {
    keepNext: true, spacing: { before: 200, after: 85, line: 265 },
  });
}

function records(title, items) {
  if (!items.length) return [];
  return items.map((item, index) => [
    ...(index === 0 ? [heading(title)] : []),
    ...(item.heading ? [paragraph(item.heading, { ...serif, bold: true }, {
      keepNext: !!(item.period || item.description), spacing: { before: 95, after: 0, line: 300 },
    })] : []),
    ...(item.period ? [paragraph(item.period, small, { keepNext: !!item.description,
      spacing: { before: 0, after: 0, line: 245 },
    })] : []),
    ...(item.description ? [paragraph(item.description)] : []),
  ]);
}

export function createResumeDocx(content) {
  validateResumeExport(content);
  const labels = content.headings ?? resumeHeadings;
  const header = columns(
    [paragraph(content.name, { ...serif, size: 52, bold: true }, { spacing: { before: 0, after: 0, line: 610 } })],
    content.contacts.map(line => paragraph(line, { ...small, color: '20252F' }, {
      spacing: { before: 0, after: 0, line: 250 },
    })),
    { ratio: 3 / 5, gap: 205, underline: true },
  );
  const bodyRows = [
    ...records(labels.work, content.work),
    ...records(labels.education, content.education),
    ...(!content.projects.length ? [[heading(labels.projects)]] : []),
    ...content.projects.map((project, index) => [
      ...(index === 0 ? [heading(labels.projects)] : []),
      paragraph(project.title, { ...serif, bold: true }, {
        keepNext: !!project.text, spacing: { before: 95, after: 40, line: 300 },
      }),
      ...(project.text ? [paragraph(project.text)] : []),
    ]),
  ];
  // Word can move an oversized table to the next page before splitting it.
  // Independent section tables let subsequent entries flow from the first page.
  const body = bodyRows.flatMap((left, index) => [
    ...(index ? [paragraph('', { ...small, size: 2 }, { spacing: { line: 20, lineRule: LineRuleType.EXACT } })] : []),
    columns(left, index === 0 ? [heading(labels.skills), paragraph(content.skills)] : [], { ratio: 5 / 8, gap: 345 }),
  ]);

  return Packer.toBlob(new Document({
    creator: 'Professional Collector',
    title: safeXmlText(content.name),
    sections: [{
      properties: { page: {
        size: { width: PAGE_WIDTH, height: PAGE_HEIGHT },
        margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN },
      } },
      children: [header, paragraph('', { ...small, size: 6 }, { spacing: { after: 110, line: 100 } }), ...body],
    }],
  }));
}

export function downloadResumeDocx(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
