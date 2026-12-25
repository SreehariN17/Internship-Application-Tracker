# ScarletTrack - Internship Application Tracker

ScarletTrack is a full-stack internship application tracker that we developed as a team of three during the Fall 2026 Rutgers Blueprint Fellowship.

As college students applying to internships ourselves, we realized how difficult it can be to keep track of applications, interviews, job postings, and important emails. Although spreadsheets are a convenient way to organize applications, they require a lot of manual work. Our goal was to build an application that maintained the simplicity of a spreadsheet while automating some of the work involved in the internship application process.

**[Live Demo](https://scarlettrack.onrender.com)**

The live demo comes preloaded with sample applications so users can explore the features without creating an account. Each visitor has their own temporary dataset, and changes made by one visitor do not affect others. The website may take a moment to load initially due to Render's free hosting plan.

## Features

All applications and interview records shown in the screenshots below are sample data used to demonstrate the project.

### 1. Bulk Import

One of our main goals was to make it easy for users to transition from their existing spreadsheets to ScarletTrack. Users can upload a CSV file or directly copy and paste their spreadsheet data. Before importing, the application maps columns, validates entries, identifies potential duplicates, and allows users to preview their data.

The example below shows 15 sample applications being imported at once.

![Bulk Import](docs/screenshots/Bulk-Import-Screenshot1.png)

### 2. Quick Add

When applying to multiple internships in one sitting, filling out an entire form for every application can become time-consuming. Quick Add allows users to enter just the company and position, automatically setting the status to Applied and the application date to the current date. Users can fill in additional details later.

![Quick Add](docs/screenshots/quick-add-screenshot.png)

### 3. Application Statistics

Rather than manually counting applications in a spreadsheet, users can view their total applications, assessments, interviews, and offers directly from the dashboard. We also included a status breakdown to help users visualize how their applications are distributed across different stages.

![Application Statistics](docs/screenshots/Application-Stats-Screenshot2.png)

### 4. Editing Applications

We wanted to maintain the convenience of editing a traditional spreadsheet. Users can click on individual cells to update application details directly within the table. Whenever an application status changes, the statistics automatically update to reflect the change.

![Editing Applications](docs/screenshots/Edit-Apps-Screenshot3.png)

### 5. Search, Filter, and Sort

As the number of applications increases, finding a specific application becomes more difficult. Users can search by company or position, filter applications by status, and sort their applications to find the information they need.

The example below shows applications filtered by the Interview status.

![Filtering Applications](docs/screenshots/Filtering-Apps-Screenshot4.png)

### 6. Interview Tracking

Users can schedule interviews directly from their applications by entering the interview type, date, and time. Upcoming interviews are displayed in a separate section of the dashboard, allowing users to keep track of their interviews alongside their applications.

![Upcoming Interviews](docs/screenshots/track-interviews-screenshot5.png)

### 7. CSV Export

We wanted users to have the flexibility to access their application data outside of ScarletTrack. Users can export either their entire application table or their currently filtered view as a CSV file, which can be opened in Excel or Google Sheets.

![CSV Export](docs/screenshots/export-csv-screenshot6.png)

### 8. Career Insights

Beyond organizing applications, we wanted ScarletTrack to help users stay consistent throughout their internship search. Users can set weekly application goals, track their application activity over time, and view suggestions for applications that may require attention.

These suggestions are generated using rule-based logic that considers application statuses, dates, and upcoming interviews.

![Career Insights](docs/screenshots/career-insights-screenshot7.png)

## How We Built It

We used HTML, CSS, and JavaScript to build an interactive frontend that communicates with our backend through HTTP requests.

The backend was developed using Python and Flask, where we implemented REST APIs to handle application management, interview scheduling, spreadsheet imports, and statistics.

We used SQLite to store application data in a relational database, with primary and foreign keys maintaining relationships between companies, applications, and interviews. SQL aggregation was used to calculate application statistics and track application activity.

We collaborated through GitHub by developing features on separate branches and integrating our work through pull requests. We also used automated Python and JavaScript tests alongside manual testing to ensure that individual features worked correctly together.

The public demo is hosted on Render using Gunicorn, with independent temporary databases for each visitor.

## Technologies Used

- **Frontend:** HTML, CSS, JavaScript
- **Backend:** Python, Flask
- **Database:** SQLite, SQL
- **Version Control:** Git, GitHub
- **Deployment:** Render, Gunicorn

## Running the Project Locally

Clone the repository:

```bash
git clone https://github.com/SreehariN17/Internship-Application-Tracker.git
cd Internship-Application-Tracker
```

Create and activate a virtual environment:

```bash
python3 -m venv .venv
source .venv/bin/activate
```

Install the dependencies:

```bash
pip install -r requirements.txt
```

Initialize the database and run the application:

```bash
python -m flask --app app init-db
python -m flask --app app run
```

Open `http://127.0.0.1:5000` in your browser.

## Contributors

- Sreehari Nair
- Samit Anand
- Vidush Chandrasekar

We developed this project as part of the Backend Software Engineering track of the Rutgers Blueprint Fellowship from September to December 2026. At the end of the fellowship, we presented ScarletTrack to an audience of 35 students, explaining our development process, discussing our technical decisions, and demonstrating the application's functionality.

## License

This project is licensed under the MIT License.