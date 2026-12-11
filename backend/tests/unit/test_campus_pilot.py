"""AspirePath 2.0 P6: pilot metrics and agreement with the college's own list."""
import pytest

from tests.unit.test_campus_drives import new_drive, setup, student_with  # noqa: F401
from tests.unit.test_institutions import act_as, client, db_session, make_college, make_user  # noqa: F401
from tests.unit.test_placement_profile import make_faculty


@pytest.mark.asyncio
async def test_pilot_metrics(client, db_session, setup):
    act_as(setup["teacher"])
    drive = await new_drive(client)
    await client.post(f"/api/campus/drives/{drive['id']}/publish")
    act_as(setup["good"])
    await client.post(f"/api/campus/my/drives/{drive['id']}/interest")
    act_as(setup["teacher"])
    await client.post(f"/api/campus/drives/{drive['id']}/shortlist", json={"user_ids": [str(setup["good"].id)]})
    data = (await client.get("/api/campus/pilot-metrics")).json()
    assert data["students"] == 3 and data["percent_verified"] == 100
    assert data["drives_run"] == 1 and data["interested"] == 1 and data["shortlisted"] == 1
    assert data["percent_shortlisted"] == 100


@pytest.mark.asyncio
async def test_compare_with_manual_list(client, db_session, setup):
    act_as(setup["teacher"])
    drive = await new_drive(client)
    await client.post(f"/api/campus/drives/{drive['id']}/publish")
    res = await client.post(f"/api/campus/drives/{drive['id']}/compare", json={"roll_numbers": ["21au001", "21AU002", "XX9"]})
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["agree"] == 1
    assert [r["roll_number"] for r in data["only_on_your_list"]] == ["21AU002", "XX9"]
    assert data["only_on_your_list"][0]["reasons"] == ["CGPA 6.9 out of 10 is below 7 out of 10"]
    assert data["only_on_your_list"][1]["reasons"] == ["Not a linked student"]
    assert data["only_eligible_here"] == [] and data["agreement_percent"] == 33


@pytest.mark.asyncio
async def test_other_college_cannot_compare(client, db_session, setup):
    act_as(setup["teacher"])
    drive = await new_drive(client)
    other = await make_college(db_session, status="approved", auto=True, domains=(("other.edu", "student"),))
    act_as(await make_faculty(db_session, other, "s@staff.other.edu"))
    res = await client.post(f"/api/campus/drives/{drive['id']}/compare", json={"roll_numbers": ["21AU001"]})
    assert res.status_code == 404
    res = await client.get(f"/api/campus/pilot-metrics?institution_id={setup['college'].id}")
    assert res.status_code == 404
