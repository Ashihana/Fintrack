from flask import Flask, request, jsonify, render_template, redirect, url_for, session
import sqlite3
import hashlib
import os
import csv
import io
from datetime import datetime
from functools import wraps

app = Flask(__name__)
app.secret_key = os.urandom(24)

DATABASE = 'finance.db'

CATEGORIES = [
    'Salary', 'Freelance', 'Investment', 'Food', 'Transport',
    'Shopping', 'Bills', 'Health', 'Education', 'Entertainment', 'Other'
]

INCOME_CATS  = {'Salary', 'Freelance', 'Investment'}
EXPENSE_CATS = {'Food', 'Transport', 'Shopping', 'Bills', 'Health', 'Education', 'Entertainment', 'Other'}


def get_db():
    conn = sqlite3.connect(DATABASE)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_db()
    conn.executescript('''
        CREATE TABLE IF NOT EXISTS users (
            id       INTEGER PRIMARY KEY AUTOINCREMENT,
            name     TEXT    NOT NULL,
            email    TEXT    NOT NULL UNIQUE,
            password TEXT    NOT NULL,
            created  TEXT    NOT NULL
        );
        CREATE TABLE IF NOT EXISTS transactions (
            id        INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id   INTEGER NOT NULL,
            desc      TEXT    NOT NULL,
            amount    REAL    NOT NULL,
            category  TEXT    NOT NULL,
            date      TEXT    NOT NULL,
            type      TEXT    NOT NULL,
            FOREIGN KEY (user_id) REFERENCES users(id)
        );
    ''')
    conn.commit()
    conn.close()


def hash_password(password):
    return hashlib.sha256(password.encode()).hexdigest()


def login_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        if 'user_id' not in session:
            return redirect(url_for('login_page'))
        return f(*args, **kwargs)
    return decorated


@app.route('/')
def root():
    if 'user_id' in session:
        return redirect(url_for('dashboard'))
    return redirect(url_for('login_page'))


@app.route('/login')
def login_page():
    if 'user_id' in session:
        return redirect(url_for('dashboard'))
    return render_template('auth.html', mode='login')


@app.route('/register')
def register_page():
    if 'user_id' in session:
        return redirect(url_for('dashboard'))
    return render_template('auth.html', mode='register')


@app.route('/dashboard')
@login_required
def dashboard():
    return render_template('dashboard.html')


@app.route('/logout')
def logout():
    session.clear()
    return redirect(url_for('login_page'))


# ── Auth API ──────────────────────────────────────────────

@app.route('/api/auth/register', methods=['POST'])
def register():
    data = request.get_json()
    name     = data.get('name', '').strip()
    email    = data.get('email', '').strip().lower()
    password = data.get('password', '')

    if not name or not email or not password:
        return jsonify({'error': 'All fields are required'}), 400
    if len(password) < 6:
        return jsonify({'error': 'Password must be at least 6 characters'}), 400

    conn = get_db()
    existing = conn.execute('SELECT id FROM users WHERE email = ?', (email,)).fetchone()
    if existing:
        conn.close()
        return jsonify({'error': 'Email already registered'}), 409

    conn.execute(
        'INSERT INTO users (name, email, password, created) VALUES (?, ?, ?, ?)',
        (name, email, hash_password(password), datetime.now().strftime('%Y-%m-%d'))
    )
    conn.commit()
    user = conn.execute('SELECT * FROM users WHERE email = ?', (email,)).fetchone()
    conn.close()

    session['user_id']   = user['id']
    session['user_name'] = user['name']
    session['user_email'] = user['email']
    return jsonify({'message': 'Registered successfully', 'name': user['name']})


@app.route('/api/auth/login', methods=['POST'])
def login():
    data     = request.get_json()
    email    = data.get('email', '').strip().lower()
    password = data.get('password', '')

    conn = get_db()
    user = conn.execute('SELECT * FROM users WHERE email = ? AND password = ?',
                        (email, hash_password(password))).fetchone()
    conn.close()

    if not user:
        return jsonify({'error': 'Invalid email or password'}), 401

    session['user_id']    = user['id']
    session['user_name']  = user['name']
    session['user_email'] = user['email']
    return jsonify({'message': 'Login successful', 'name': user['name']})


@app.route('/api/auth/me')
@login_required
def me():
    return jsonify({
        'id':    session['user_id'],
        'name':  session['user_name'],
        'email': session['user_email']
    })


# ── Transactions API ──────────────────────────────────────

@app.route('/api/transactions', methods=['GET'])
@login_required
def get_transactions():
    uid       = session['user_id']
    ftype     = request.args.get('type', 'all')
    fcat      = request.args.get('category', 'all')
    fmonth    = request.args.get('month', 'all')

    query  = 'SELECT * FROM transactions WHERE user_id = ?'
    params = [uid]

    if ftype != 'all':
        query += ' AND type = ?'
        params.append(ftype)
    if fcat != 'all':
        query += ' AND category = ?'
        params.append(fcat)
    if fmonth != 'all':
        query += ' AND strftime("%Y-%m", date) = ?'
        params.append(fmonth)

    query += ' ORDER BY date DESC, id DESC'

    conn = get_db()
    rows = conn.execute(query, params).fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])


@app.route('/api/transactions', methods=['POST'])
@login_required
def add_transaction():
    data = request.get_json()
    uid  = session['user_id']

    desc     = data.get('desc', '').strip()
    amount   = data.get('amount')
    category = data.get('category', '')
    date     = data.get('date', '')
    ttype    = data.get('type', '')

    if not all([desc, amount, category, date, ttype]):
        return jsonify({'error': 'All fields required'}), 400

    try:
        amount = float(amount)
        if amount <= 0:
            raise ValueError
    except ValueError:
        return jsonify({'error': 'Invalid amount'}), 400

    conn = get_db()
    cursor = conn.execute(
        'INSERT INTO transactions (user_id, desc, amount, category, date, type) VALUES (?,?,?,?,?,?)',
        (uid, desc, amount, category, date, ttype)
    )
    conn.commit()
    row = conn.execute('SELECT * FROM transactions WHERE id = ?', (cursor.lastrowid,)).fetchone()
    conn.close()
    return jsonify(dict(row)), 201


@app.route('/api/transactions/<int:tid>', methods=['DELETE'])
@login_required
def delete_transaction(tid):
    uid = session['user_id']
    conn = get_db()
    conn.execute('DELETE FROM transactions WHERE id = ? AND user_id = ?', (tid, uid))
    conn.commit()
    conn.close()
    return jsonify({'message': 'Deleted'})


@app.route('/api/summary')
@login_required
def summary():
    uid = session['user_id']
    conn = get_db()
    income  = conn.execute("SELECT COALESCE(SUM(amount),0) t FROM transactions WHERE user_id=? AND type='income'", (uid,)).fetchone()['t']
    expense = conn.execute("SELECT COALESCE(SUM(amount),0) t FROM transactions WHERE user_id=? AND type='expense'", (uid,)).fetchone()['t']
    count   = conn.execute("SELECT COUNT(*) c FROM transactions WHERE user_id=?", (uid,)).fetchone()['c']
    conn.close()
    return jsonify({'income': round(income, 2), 'expense': round(expense, 2),
                    'balance': round(income - expense, 2), 'count': count})


@app.route('/api/charts/category')
@login_required
def chart_category():
    uid = session['user_id']
    ttype = request.args.get('type', 'expense')
    conn = get_db()
    rows = conn.execute(
        'SELECT category, ROUND(SUM(amount),2) total FROM transactions WHERE user_id=? AND type=? GROUP BY category ORDER BY total DESC',
        (uid, ttype)
    ).fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])


@app.route('/api/charts/monthly')
@login_required
def chart_monthly():
    uid = session['user_id']
    conn = get_db()
    rows = conn.execute('''
        SELECT strftime('%Y-%m', date) month,
               ROUND(SUM(CASE WHEN type='income'  THEN amount ELSE 0 END),2) income,
               ROUND(SUM(CASE WHEN type='expense' THEN amount ELSE 0 END),2) expense
        FROM transactions WHERE user_id=?
        GROUP BY month ORDER BY month ASC LIMIT 12
    ''', (uid,)).fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])


@app.route('/api/export/csv')
@login_required
def export_csv():
    from flask import Response
    uid = session['user_id']
    conn = get_db()
    rows = conn.execute('SELECT date, desc, category, type, amount FROM transactions WHERE user_id=? ORDER BY date DESC', (uid,)).fetchall()
    conn.close()

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(['Date', 'Description', 'Category', 'Type', 'Amount'])
    for r in rows:
        writer.writerow([r['date'], r['desc'], r['category'], r['type'], r['amount']])

    return Response(
        output.getvalue(),
        mimetype='text/csv',
        headers={'Content-Disposition': 'attachment; filename=transactions.csv'}
    )


@app.route('/api/import/csv', methods=['POST'])
@login_required
def import_csv():
    uid = session['user_id']
    if 'file' not in request.files:
        return jsonify({'error': 'No file uploaded'}), 400

    file = request.files['file']
    stream = io.StringIO(file.stream.read().decode('utf-8'))
    reader = csv.DictReader(stream)

    conn = get_db()
    count = 0
    errors = []
    for i, row in enumerate(reader, 1):
        try:
            desc     = row.get('Description', '').strip()
            amount   = float(row.get('Amount', 0))
            category = row.get('Category', 'Other').strip()
            date     = row.get('Date', '').strip()
            ttype    = row.get('Type', '').strip().lower()

            if not desc or amount <= 0 or ttype not in ('income', 'expense') or not date:
                errors.append(f'Row {i}: invalid data')
                continue

            conn.execute(
                'INSERT INTO transactions (user_id, desc, amount, category, date, type) VALUES (?,?,?,?,?,?)',
                (uid, desc, amount, category, date, ttype)
            )
            count += 1
        except Exception as e:
            errors.append(f'Row {i}: {str(e)}')

    conn.commit()
    conn.close()
    return jsonify({'imported': count, 'errors': errors})


@app.route('/api/categories')
def get_categories():
    return jsonify(CATEGORIES)


if __name__ == '__main__':
    init_db()
    app.run(debug=True)
