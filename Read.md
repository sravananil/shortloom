#Here is how to run ShortLoom locally using two PowerShell terminals from the project root (c:\Users\ANIL KUMAR\OneDrive\Desktop\shortloom).

#PowerShell 1: backend
cd c:\Users\ANIL KUMAR\OneDrive\Desktop\shortloom
Run this backend Terminal command : cd "c:\Users\ANIL KUMAR\OneDrive\Desktop\shortloom\backend"
.\venv\Scripts\python.exe server.py

#PowerShell 2: frontend
cd c:\Users\ANIL KUMAR\OneDrive\Desktop\shortloom\frontend
npm run dev

#After both start
Open http://localhost:5173 in your browser.
