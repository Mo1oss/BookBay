const mysql = require('mysql2/promise');
const dotenv = require('dotenv');
dotenv.config();

// One shared pool of connections that every controller uses
const db = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    decimalNumbers: true // return prices as numbers, not strings
});

// ---------- Tables (created when the server starts, if they don't exist) ----------

// is_active: 1 = can log in, 0 = deactivated by the admin
const createUserTable = `CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('user', 'admin') NOT NULL DEFAULT 'user',
    address VARCHAR(500) NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
)`;

// Every row is one listing: a used copy has its own condition, note, price and stock
const createBookTable = `CREATE TABLE IF NOT EXISTS books (
    id INT AUTO_INCREMENT PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    author VARCHAR(255) NOT NULL,
    genre VARCHAR(100) NOT NULL,
    isbn VARCHAR(20) NULL,
    description TEXT NULL,
    book_condition ENUM('New', 'Like New', 'Very Good', 'Good', 'Acceptable') NOT NULL DEFAULT 'New',
    condition_note VARCHAR(255) NULL,
    price DECIMAL(10, 2) NOT NULL,
    stock INT NOT NULL DEFAULT 0,
    cover_url VARCHAR(500) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT chk_books_price CHECK (price >= 0),
    CONSTRAINT chk_books_stock CHECK (stock >= 0)
)`;

const createWishlistTable = `CREATE TABLE IF NOT EXISTS wishlist_items (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    book_id INT NOT NULL,
    added_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, book_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE
)`;

const createCartTable = `CREATE TABLE IF NOT EXISTS cart_items (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    book_id INT NOT NULL,
    quantity INT NOT NULL DEFAULT 1,
    added_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, book_id),
    CHECK (quantity > 0),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE
)`;

// Only the payment status, a reference and the last 4 card digits are stored
const createOrderTable = `CREATE TABLE IF NOT EXISTS orders (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    status ENUM('pending', 'paid', 'processing', 'shipped', 'delivered', 'cancelled') NOT NULL DEFAULT 'pending',
    total DECIMAL(10, 2) NOT NULL,
    delivery_address VARCHAR(500) NOT NULL,
    payment_status ENUM('unpaid', 'paid', 'failed', 'refunded') NOT NULL DEFAULT 'unpaid',
    payment_ref VARCHAR(50) NULL,
    card_last4 CHAR(4) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
)`;

// Title, condition and price are copied so old orders stay correct if the book changes
const createOrderItemTable = `CREATE TABLE IF NOT EXISTS order_items (
    id INT AUTO_INCREMENT PRIMARY KEY,
    order_id INT NOT NULL,
    book_id INT NULL,
    title VARCHAR(255) NOT NULL,
    book_condition VARCHAR(20) NOT NULL,
    unit_price DECIMAL(10, 2) NOT NULL,
    quantity INT NOT NULL,
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE SET NULL
)`;

// One row every time an order changes status (used for the tracking timeline)
const createOrderHistoryTable = `CREATE TABLE IF NOT EXISTS order_status_history (
    id INT AUTO_INCREMENT PRIMARY KEY,
    order_id INT NOT NULL,
    status VARCHAR(20) NOT NULL,
    note VARCHAR(255) NULL,
    changed_by INT NULL,
    changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    FOREIGN KEY (changed_by) REFERENCES users(id) ON DELETE SET NULL
)`;

// The order matters: a table must exist before another table points to it
const createTables = [
    createUserTable,
    createBookTable,
    createWishlistTable,
    createCartTable,
    createOrderTable,
    createOrderItemTable,
    createOrderHistoryTable
];

// ---------- Sample data (only added when the tables are empty) ----------

const sampleBooks = `INSERT INTO books (title, author, genre, isbn, description, book_condition, condition_note, price, stock) VALUES
('Clean Code', 'Robert C. Martin', 'Programming', '9780132350884',
 'A handbook of agile software craftsmanship: how to write code that is easy to read, change and test.',
 'New', NULL, 1850.00, 8),
('Clean Code', 'Robert C. Martin', 'Programming', '9780132350884',
 'A handbook of agile software craftsmanship: how to write code that is easy to read, change and test.',
 'Good', 'Yellow highlighting in chapters 2 to 4. Spine slightly creased.', 950.00, 2),
('The Pragmatic Programmer', 'David Thomas, Andrew Hunt', 'Programming', '9780135957059',
 'Practical advice for becoming a better developer, from personal responsibility to flexible architecture.',
 'New', NULL, 2100.00, 5),
('Eloquent JavaScript', 'Marijn Haverbeke', 'Programming', '9781593279509',
 'A modern introduction to JavaScript programming, covering the language, the browser and Node.js.',
 'New', NULL, 1400.00, 10),
('Eloquent JavaScript', 'Marijn Haverbeke', 'Programming', '9781593279509',
 'A modern introduction to JavaScript programming, covering the language, the browser and Node.js.',
 'Very Good', 'Name written on the first page. No other marks.', 800.00, 1),
('Introduction to Algorithms', 'Thomas H. Cormen et al.', 'Computer Science', '9780262033848',
 'The classic algorithms textbook used in university courses around the world.',
 'New', NULL, 3200.00, 3),
('Introduction to Algorithms', 'Thomas H. Cormen et al.', 'Computer Science', '9780262033848',
 'The classic algorithms textbook used in university courses around the world.',
 'Like New', 'Opened once. No highlighting or notes.', 2400.00, 1),
('Design Patterns', 'Erich Gamma et al.', 'Computer Science', '9780201633610',
 'The Gang of Four catalogue of 23 reusable object-oriented design patterns.',
 'Acceptable', 'Heavy pencil notes in the margins and a torn dust jacket. All pages present.', 700.00, 1),
('1984', 'George Orwell', 'Classics', '9780451524935',
 'A dystopian novel about surveillance, propaganda and a man who dares to think for himself.',
 'New', NULL, 380.00, 15),
('1984', 'George Orwell', 'Classics', '9780451524935',
 'A dystopian novel about surveillance, propaganda and a man who dares to think for himself.',
 'Acceptable', 'Cover worn and pages yellowed. Fully readable.', 120.00, 2),
('To Kill a Mockingbird', 'Harper Lee', 'Classics', '9780061120084',
 'A story of racial injustice and childhood innocence in a small Alabama town.',
 'New', NULL, 450.00, 7),
('Pride and Prejudice', 'Jane Austen', 'Classics', '9780141439518',
 'Elizabeth Bennet and Mr Darcy in one of the best-loved novels in English literature.',
 'Very Good', 'Small crease on the back cover.', 180.00, 3),
('The Great Gatsby', 'F. Scott Fitzgerald', 'Classics', '9780743273565',
 'Jay Gatsby and the American Dream in the Jazz Age.',
 'New', NULL, 350.00, 0),
('Dune', 'Frank Herbert', 'Science Fiction', '9780441172719',
 'On the desert planet Arrakis, young Paul Atreides is drawn into a war over the most valuable substance in the universe.',
 'New', NULL, 650.00, 6),
('Dune', 'Frank Herbert', 'Science Fiction', '9780441172719',
 'On the desert planet Arrakis, young Paul Atreides is drawn into a war over the most valuable substance in the universe.',
 'Very Good', 'Light shelf wear on the corners.', 340.00, 0),
('The Hobbit', 'J.R.R. Tolkien', 'Fantasy', '9780547928227',
 'Bilbo Baggins leaves his comfortable home for an adventure with a wizard and thirteen dwarves.',
 'New', NULL, 520.00, 9),
('Sapiens', 'Yuval Noah Harari', 'History', '9780062316097',
 'A brief history of humankind, from the Stone Age to the present day.',
 'New', NULL, 780.00, 4),
('Sapiens', 'Yuval Noah Harari', 'History', '9780062316097',
 'A brief history of humankind, from the Stone Age to the present day.',
 'Good', 'Some underlining in pencil in part one.', 390.00, 2),
('Thinking, Fast and Slow', 'Daniel Kahneman', 'Psychology', '9780374533557',
 'How the two systems of thinking shape our judgements and decisions.',
 'Like New', 'Read once, looks new.', 520.00, 1),
('Atomic Habits', 'James Clear', 'Self-Help', '9780735211292',
 'An easy and proven way to build good habits and break bad ones.',
 'New', NULL, 690.00, 12)`;

// Passwords are hashed in server.js before these users are saved
const sampleUsers = [
    { name: 'BookBay Admin', email: 'admin@bookbay.com', password: 'Admin@123', role: 'admin', address: null },
    { name: 'Sara Ahmed', email: 'sara@example.com', password: 'Customer@123', role: 'user', address: '12 Tahrir Street, Dokki, Giza, Egypt' }
];

module.exports = {
    db,
    createTables,
    sampleBooks,
    sampleUsers
};
