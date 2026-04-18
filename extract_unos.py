import re
import requests
from bs4 import BeautifulSoup

def fetch_unos_data():
    url = "https://hrsa.unos.org/data/allocation-calculators/cpra-calculator/"
    response = requests.get(url)
    
    # Very basic parsing
    soup = BeautifulSoup(response.text, 'html.parser')
    
    # Let's just find the antigen select boxes or divs
    # We might need to look for specific IDs or classes
    selects = soup.find_all('select')
    
    print(f"Found {len(selects)} selects")
    for s in selects:
        print(s.get('id'), s.get('name'))
        options = s.find_all('option')
        print(f"  {len(options)} options")
        
    # Maybe they are not selects but divs
    inputs = soup.find_all('input', type='checkbox')
    print(f"Found {len(inputs)} checkboxes")
    
    # Or let's look for script tags that might contain the data
    scripts = soup.find_all('script')
    for script in scripts:
        if script.string and 'cpra' in script.string.lower():
            print("Found cpra in script")
            
fetch_unos_data()
