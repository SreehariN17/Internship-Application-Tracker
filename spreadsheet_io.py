"""CSV/TSV parsing, preview normalization, and safe flat CSV output."""
import csv
from datetime import date, datetime
import io
import re

MAX_INPUT_BYTES = 2 * 1024 * 1024
MAX_IMPORT_ROWS = 1000
FIELDS = ('company_name', 'position', 'status', 'applied_date', 'notes',
          'job_posting_url', 'application_portal_url')
HEADERS = ('Company', 'Position', 'Status', 'Applied Date', 'Notes',
           'Job Posting URL', 'Application Portal URL')
ALIASES = {
    'company_name': ('company', 'company name', 'employer'),
    'position': ('position', 'role', 'job title', 'internship'),
    'status': ('status', 'application status'),
    'applied_date': ('applied date', 'date applied', 'application date', 'date'),
    'notes': ('notes', 'comments'),
    'job_posting_url': ('job posting', 'job url', 'job posting url'),
    'application_portal_url': ('application portal', 'portal url', 'application portal url'),
}
STATUS_ALIASES = {
    'applied': 'Applied', 'submitted': 'Applied', 'application submitted': 'Applied',
    'assessment': 'Assessment', 'online assessment': 'Assessment', 'oa': 'Assessment',
    'interview': 'Interview', 'interviewing': 'Interview',
    'offer': 'Offer', 'offered': 'Offer', 'rejected': 'Rejected', 'rejection': 'Rejected',
    'withdrawn': 'Withdrawn', 'withdrawal': 'Withdrawn',
}


def normalized_text(value):
    return ' '.join(value.strip().casefold().split())


def parse_source(text, source_format):
    if not isinstance(text, str):
        raise ValueError('Input must be UTF-8 text no larger than 2 MB.')
    try:
        size = len(text.encode('utf-8'))
    except UnicodeError as error:
        raise ValueError('Input must contain valid UTF-8 text.') from error
    if size > MAX_INPUT_BYTES:
        raise ValueError('Input must be UTF-8 text no larger than 2 MB.')
    if source_format not in ('csv', 'tsv'):
        raise ValueError('format must be csv or tsv.')
    try:
        reader = csv.reader(io.StringIO(text.removeprefix('\ufeff'), newline=''),
                            delimiter=',' if source_format == 'csv' else '\t', strict=True)
        headers = next(reader, None)
        if not headers or not any(header.strip() for header in headers):
            raise ValueError('Include a header row with at least one column.')
        if len(headers) > 100:
            raise ValueError('At most 100 source columns are supported.')
        rows = []
        for number, values in enumerate(reader, start=2):
            if not any(value.strip() for value in values):
                continue
            rows.append((number, values))
            if len(rows) > MAX_IMPORT_ROWS:
                raise ValueError('Import at most 1,000 application rows at a time.')
        if not rows:
            raise ValueError('No application rows were found after the header.')
        return headers, rows
    except csv.Error as error:
        raise ValueError(f'Could not parse the spreadsheet. Check quoting and cell sizes (maximum {csv.field_size_limit():,} characters per cell).') from error


def column_mapping(headers, supplied=None):
    if supplied is None:
        mapping = {field: None for field in FIELDS}
        for index, header in enumerate(headers):
            name = normalized_text(re.sub(r'[_-]+', ' ', header))
            for field, aliases in ALIASES.items():
                if name in aliases and mapping[field] is None:
                    mapping[field] = index
        return mapping
    if not isinstance(supplied, dict) or set(supplied) - set(FIELDS):
        raise ValueError('mapping must contain supported application fields only.')
    mapping = {field: supplied.get(field) for field in FIELDS}
    used = []
    for value in mapping.values():
        if value is None:
            continue
        if type(value) is not int or not 0 <= value < len(headers) or value in used:
            raise ValueError('Map each source column at most once, using a valid column index or null.')
        used.append(value)
    return mapping


def iso_date(value):
    if re.fullmatch(r'\d{4}-\d{2}-\d{2}', value):
        return date.fromisoformat(value).isoformat()
    if re.fullmatch(r'\d{1,2}/\d{1,2}/\d{4}', value):
        return datetime.strptime(value, '%m/%d/%Y').date().isoformat()
    raise ValueError('Use YYYY-MM-DD or MM/DD/YYYY.')


def local_date(value):
    if not isinstance(value, str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', value):
        raise ValueError('local_date must be today’s local date in YYYY-MM-DD format.')
    try:
        return date.fromisoformat(value).isoformat()
    except ValueError as error:
        raise ValueError('local_date must be a valid date in YYYY-MM-DD format.') from error


def duplicate_key(application):
    return (normalized_text(application['company_name']), normalized_text(application['position']), application['applied_date'])


def existing_keys(connection):
    rows = connection.execute(
        'SELECT c.name AS company_name, a.position, a.applied_date FROM applications AS a '
        'JOIN companies AS c ON c.id = a.company_id'
    ).fetchall()
    return {duplicate_key(dict(row)) for row in rows}


def build_preview(connection, text, source_format, supplied_mapping, today, validate):
    headers, source_rows = parse_source(text, source_format)
    mapping = column_mapping(headers, supplied_mapping)
    today = local_date(today)
    database_keys = existing_keys(connection)
    seen = set()
    rows = []
    for number, values in source_rows:
        errors = []
        defaults = []
        if len(values) > len(headers):
            errors.append('More values than header columns; correct the source row.')
        application = {}
        for field, index in mapping.items():
            application[field] = values[index] if index is not None and index < len(values) else ''
        for field in ('company_name', 'position'):
            application[field] = application[field].strip()
        raw_status = application['status'].strip()
        if not raw_status:
            application['status'] = 'Applied'
            defaults.append('status')
        else:
            application['status'] = STATUS_ALIASES.get(normalized_text(raw_status), raw_status)
        raw_date = application['applied_date'].strip()
        if not raw_date:
            application['applied_date'] = today
            defaults.append('applied_date')
        else:
            try:
                application['applied_date'] = iso_date(raw_date)
            except ValueError:
                errors.append('applied_date must be a real date in YYYY-MM-DD or MM/DD/YYYY format.')
        application['notes'] = application['notes'] or None
        try:
            validate(application)
        except ValueError as error:
            errors.append(str(error))
        sources = []
        if not errors:
            key = duplicate_key(application)
            if key in database_keys:
                sources.append('database')
            if key in seen:
                sources.append('file')
            seen.add(key)
        rows.append({'row': number, 'application': application, 'errors': errors, 'valid': not errors,
                     'defaults': defaults, 'duplicate': bool(sources), 'duplicate_sources': sources})
    return {'headers': headers, 'mapping': mapping, 'rows': rows,
            'summary': {'total': len(rows), 'valid': sum(row['valid'] for row in rows),
                        'invalid': sum(not row['valid'] for row in rows),
                        'duplicates': sum(row['duplicate'] for row in rows),
                        'defaulted': sum(bool(row['defaults']) for row in rows)}}


def safe_csv_value(value):
    text = '' if value is None else str(value)
    # Spreadsheet apps can ignore leading whitespace/control characters before formulas.
    probe = re.sub(r'^[\s\x00-\x1f\ufeff]+', '', text)
    if text and (ord(text[0]) < 32 or probe.startswith(('=', '+', '-', '@'))):
        return "'" + text
    return text


def csv_output(applications):
    output = io.StringIO(newline='')
    writer = csv.writer(output, quoting=csv.QUOTE_ALL, lineterminator='\r\n')
    writer.writerow(HEADERS)
    for application in applications:
        writer.writerow([safe_csv_value(application.get(field)) for field in FIELDS])
    return '\ufeff' + output.getvalue()  # Excel recognizes UTF-8 reliably with a BOM.
