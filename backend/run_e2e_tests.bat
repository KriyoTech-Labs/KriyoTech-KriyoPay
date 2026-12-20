@echo off
cd "E:\Companies_Work\GearLogic_Automation\Projects\KriyoTech-CollectFlow\backend"
call .venv\Scripts\activate
python -m pytest hr/tests/test_hr_apis.py -v 2>&1
pause