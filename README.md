# HR Ally + HerAlly

HR Ally + HerAlly is a full-stack Human Resource Management System (HRMS) and employee wellness platform developed as a portfolio-ready project for DataHat Technologies. The system combines traditional HR operations with an integrated wellness experience through HerAlly, demonstrating workforce management, employee engagement, recruitment workflows, payroll processing, and consultation support in a realistic business environment.

## Key Features

### HRMS (HR Ally)

* Role-based authentication (Superadmin, Admin, Employee)
* Employee management and directory
* Attendance tracking and reporting
* Payroll processing with PDF payslip generation
* Recruitment and applicant tracking pipeline
* Department management
* Asset allocation and tracking
* Employee document management
* Performance reviews
* Leave management and leave balance tracking
* Announcements and company communications
* Consultation center for HR support
* Audit logs and activity tracking
* Dashboard with live KPIs and analytics

### HerAlly Wellness Module

* Wellness support resources
* Leave assistance workflows
* Period support tracking
* Self-consultation tools
* Employee engagement features
* Integrated HRMS wellness insights

## Demo Credentials

### Superadmin

Username: admin
Password: admin123

### Admin

Username: hr.manager
Password: admin123

### Employees

Username: rahul.sharma
Password: admin123

Username: priya.verma
Password: admin123

## Technology Stack

### Backend

* Node.js
* Express.js
* SQLite (node:sqlite)
* bcrypt
* Nodemailer
* PDFKit

### Frontend

* HTML5
* CSS3
* Vanilla JavaScript
* Lucide Icons

## Project Structure

hr-ally/
├── public/
├── data/
├── server.js
├── seed.js

public/
server.js
mailService.js

## Installation

npm install

cd hr-ally
npm install

node seed.js
node server.js

Application URL:
http://localhost:3000

## Architecture

SQLite serves as the primary data source for HR Ally. Runtime operations are performed through Express APIs backed by SQLite. Demo JSON files inside hr-ally/data are generated for demonstration purposes and should not be treated as the production data source.

HerAlly operates as a separate wellness module and can be accessed through the HRMS integration layer.

## Future Enhancements

* Email notifications for recruitment workflows
* Organization hierarchy visualization
* Advanced analytics dashboard
* Multi-company support
* Cloud deployment support
* REST API documentation
* Dark mode support

## Screenshots

Add screenshots for:

* Login Page
* Dashboard
* Employee Management
* Recruitment Pipeline
* Payroll System
* Consultation Center
* HerAlly Wellness Module

## License

This project is intended for educational, portfolio, internship, and demonstration purposes.

