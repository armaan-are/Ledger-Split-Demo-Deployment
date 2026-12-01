"""Fill a running LedgerSplit API with realistic demo data.

Usage (with the backend running):
    python seed_demo.py                       # http://localhost:8000
    python seed_demo.py http://127.0.0.1:8001

Creates three roommates (password for all: demo-password) sharing
"Apartment 4B", plus personal expenses across this month and last month.
Everything goes through the public API, so split and permission rules apply
exactly as they do in the app. Safe to re-run: existing accounts log in.
"""
import sys
from datetime import date, timedelta

import httpx

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8000"
PASSWORD = "demo-password"
PEOPLE = [("Sam Student", "sam@uconn.edu"), ("Jo Roommate", "jo@uconn.edu"), ("Alex Rivera", "alex@uconn.edu")]


def session(name: str, email: str) -> httpx.Client:
    client = httpx.Client(base_url=BASE, timeout=10)
    r = client.post("/api/auth/register", json={"name": name, "email": email, "password": PASSWORD})
    if r.status_code == 409:
        r = client.post("/api/auth/login", json={"email": email, "password": PASSWORD})
    r.raise_for_status()
    return client


def add(client: httpx.Client, dollars: float, day: date, category: str, note: str, group_id=None) -> None:
    client.post("/api/expenses", json={"amount_cents": round(dollars * 100), "date": day.isoformat(),
                                       "category": category, "note": note, "group_id": group_id}).raise_for_status()


def main() -> None:
    try:
        httpx.get(f"{BASE}/api/health", timeout=5).raise_for_status()
    except httpx.HTTPError:
        sys.exit(f"Backend is not reachable at {BASE}. Start it first.")

    sam, jo, alex = (session(n, e) for n, e in PEOPLE)
    if sam.get("/api/expenses").json():
        sys.exit("Demo data already exists for sam@uconn.edu; reset the database to seed again.")

    group = sam.post("/api/groups", json={"name": "Apartment 4B"}).json()
    for _, email in PEOPLE[1:]:
        sam.post(f"/api/groups/{group['id']}/members", json={"email": email}).raise_for_status()
    gid = group["id"]

    today = date.today()
    this_month = lambda d: today.replace(day=min(d, today.day))  # never in the future
    last_month = (today.replace(day=1) - timedelta(days=1))
    prev = lambda d: last_month.replace(day=min(d, last_month.day))

    # Shared apartment costs (split equally across the three roommates)
    add(sam, 1800.00, this_month(1), "Rent", f"{today:%B} rent", gid)
    add(jo, 89.97, this_month(2), "Utilities", "Electric bill", gid)
    add(alex, 60.00, this_month(1), "Utilities", "Internet", gid)
    add(sam, 86.40, this_month(3), "Food", "Weekly groceries", gid)
    add(jo, 1800.00, prev(1), "Rent", f"{last_month:%B} rent", gid)
    add(alex, 112.35, prev(14), "Food", "Thanksgiving groceries", gid)

    # Sam's personal spending
    add(sam, 12.34, this_month(1), "Food", "Lunch at Student Union")
    add(sam, 45.00, this_month(2), "School", "Lab manual")
    add(sam, 18.50, this_month(3), "Entertainment", "Movie night")
    add(sam, 25.00, this_month(2), "Transport", "Bus pass top-up")
    add(sam, 64.99, prev(20), "School", "Textbook")
    add(sam, 9.75, prev(22), "Food", "Coffee and bagel")

    # A little for the others so their dashboards aren't empty
    add(jo, 32.10, this_month(2), "Entertainment", "Concert ticket")
    add(alex, 14.25, this_month(1), "Food", "Pizza")

    print(f"Seeded {BASE}")
    for name, email in PEOPLE:
        print(f"  {name:<12} {email:<16} password: {PASSWORD}")


if __name__ == "__main__":
    main()
