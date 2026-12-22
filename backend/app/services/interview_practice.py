"""Written interview practice: reviewed prompts, answer structures and follow-up questions.

Everything here works without an AI provider. AI only improves follow-ups when it is on and the student agrees.
"""
import re
from typing import Iterable, Optional

QUESTIONS_BY_MINUTES = {10: 3, 20: 5, 30: 7}

STRUCTURES = {
    "story": ["Situation: one sentence of background", "Task: what you had to do", "Action: the steps you took",
              "Result: what changed, with a number if you have one"],
    "explain": ["Define it in one sentence", "Give a small example", "Say when you would not use it", "Say how you would check it works"],
    "decide": ["State the goal and the limits", "List two options", "Choose one and give the reason", "Say how you would follow up"],
    "discuss": ["Open with your position in one sentence", "Give one reason and one example", "Answer the strongest opposite view",
                "Close with a short summary"],
}

GROUP_TOPICS = {
    "beginner": ["Should colleges replace some written exams with projects?", "Is working from home good for fresh graduates?",
                 "Do online courses teach as well as classrooms?"],
    "intermediate": ["Will AI tools create more jobs than they remove?", "Should companies hire for skills instead of degrees?",
                     "Should a team delay a launch to fix small defects?"],
    "advanced": ["Should governments limit how companies use personal data?", "Is a startup a better first job than a large company?",
                 "Should AI be allowed to make hiring decisions?"],
}

TECHNICAL = {
    "beginner": ["Explain a basic idea in {skill} and give a small example.", "Where have you used {skill}, or where would you use it?",
                 "What mistake do beginners often make with {skill}?"],
    "intermediate": ["Compare two ways to solve a common problem with {skill}.", "How would you find the cause of a bug in work that uses {skill}?",
                     "How do you test work that uses {skill}?"],
    "advanced": ["Design a small system for a {role} that relies on {skill}. Explain the trade-offs.",
                 "How would work built with {skill} change if usage grew one hundred times?",
                 "What are the security or reliability risks when using {skill}?"],
}

PROMPTS = {
    "hr": ("story", ["Tell me about yourself in under a minute.", "Why are you interested in the {role} role?",
                     "Describe a time you learned something difficult.", "Describe how you handled a disagreement in a team.",
                     "What is one weakness you are working on?", "Describe a time you missed a target. What did you change?",
                     "Where do you want to be in three years?"]),
    "project": ("story", ["Describe one project, its goal and your own contribution.", "Which design decision are you most unsure about, and why?",
                          "What was the hardest bug and how did you find it?", "How did you test the project?",
                          "What would you change if you started again?", "How would the project handle many more users?",
                          "What did you learn from someone else on the project?"]),
    "resume": ("story", ["Summarise your most relevant skill for the {role} role.", "What evidence supports that skill?",
                         "Describe the impact of one accomplishment.", "Which item on your resume would you explain first, and why?",
                         "Which skill on your resume is the weakest today?", "How do your studies connect to the {role} role?",
                         "What have you learned in the last three months?"]),
    "managerial": ("decide", ["How would you prioritise two urgent tasks?", "How would you tell a client about a missed deadline?",
                              "Two requirements conflict. What do you do?", "A teammate is falling behind. How do you respond?",
                              "How would you split a two week task into steps?", "You disagree with your manager's decision. What do you do?",
                              "How do you decide that work is good enough to ship?"]),
    "communication": ("explain", ["Explain a technical topic to someone who is not technical.", "Rewrite this politely: 'You sent the wrong file again.'",
                                  "Summarise a project in three clear sentences.", "How would you ask for clearer feedback?",
                                  "Explain a delay to a customer in four sentences.", "Describe a chart or a process without using a picture.",
                                  "Introduce a teammate's work to a new audience."]),
    "coding": ("explain", ["Describe your approach to a small {role} task that uses {skill}. Include edge cases.", "What is the time and memory cost of your approach?",
                           "Which test cases would you write first?", "How would you keep the solution easy to change?",
                           "Describe one failure case and how you would handle it.", "How would you review someone else's solution to this task?",
                           "How would you speed it up if the input grew a lot?"]),
}

RUBRICS = {
    "beginner": "A good answer is clear, correct and has one real example.",
    "intermediate": "A good answer compares options, gives an example and says how you checked the result.",
    "advanced": "A good answer covers trade-offs, limits, failure cases and how you would measure success.",
}

INTERVIEW_TYPES = ("technical", "hr", "project", "resume", "managerial", "coding", "communication", "group_discussion")


def opening_prompts(kind: str, role: str, skills: list[str], level: str, minutes: int) -> list[dict]:
    """The planned questions. Longer sessions ask more of them."""
    count = QUESTIONS_BY_MINUTES[minutes]
    skills = skills or ["the main tools of this role"]
    if kind == "technical":
        structure = "explain"
        templates = TECHNICAL[level]
        questions = [templates[i % len(templates)].format(skill=skills[i % len(skills)], role=role) for i in range(count)]
        if len(set(questions)) < count:  # fewer skills than questions: move the pairing along instead of repeating
            pairs = [(t, s) for s in skills for t in templates]
            questions = [t.format(skill=s, role=role) for t, s in pairs[:count]]
            other = [t.format(skill=skills[0], role=role) for name, ts in TECHNICAL.items() if name != level for t in ts]
            questions += other[:count - len(questions)]
    elif kind == "group_discussion":
        structure = "discuss"
        steps = ["Write your opening statement.", "A teammate disagrees with you. Reply politely.", "Summarise the discussion for the group."]
        questions = [f"{topic} {step}" for topic in GROUP_TOPICS[level] for step in steps][:count]
    else:
        structure, questions = PROMPTS[kind]
        questions = [q.format(role=role, skill=skills[0]) for q in questions[:count]]
    return [{"question": q, "rubric": RUBRICS[level], "structure": STRUCTURES[structure], "level": level, "minutes": minutes}
            for q in questions]


def static_follow_up(answer: str, skills: Iterable[str]) -> str:
    """A follow-up taken from what the student actually wrote, with no provider call."""
    words = answer.split()
    if len(words) < 25:
        return "Your answer was short. What is one specific example, and what was the result?"
    lowered = answer.lower()
    for skill in skills:
        if re.search(rf"(?<![a-z0-9]){re.escape(skill.lower())}(?![a-z0-9])", lowered):
            return f"You mentioned {skill}. Why was it the right choice there, and what else did you consider?"
    if not re.search(r"\d", answer):
        return "How would you measure the result you described? Give a number or a clear check."
    if re.search(r"\bwe\b", lowered) and not re.search(r"\bi\b", lowered):
        return "You described what the team did. What was your own part?"
    return "What was the hardest part of what you described, and what would you do differently next time?"


def drive_checklist(drive: dict, tracks: dict, fallback_role: Optional[str]) -> list[str]:
    """A preparation list for a posted drive: from its own title and description, else the student's role plan."""
    posted = f"{drive.get('title') or ''} {drive.get('description') or ''}"

    def mentions(name: str) -> bool:
        if len(name) <= 2:  # "Go", "C" and "R" are also ordinary words and letters
            return bool(re.search(rf"(?<![A-Za-z0-9]){re.escape(name)}(?![A-Za-z0-9+#]| to\b)", posted))
        return bool(re.search(rf"(?<![a-z0-9]){re.escape(name.lower())}(?![a-z0-9+#])", posted.lower()))

    role = next((name for name in sorted(tracks, key=len, reverse=True) if mentions(name)), None)
    named = list(dict.fromkeys(skill["name"] for data in tracks.values() for skill in data.get("skills", []) if mentions(skill["name"])))
    source = role or fallback_role
    core = [skill["name"] for skill in tracks.get(source, {}).get("skills", []) if skill.get("is_essential", True)]
    skills = (named or core)[:5]
    out = [f"Read about {drive.get('company_name') or 'the company'} and note two reasons you want to join."]
    out += [f"Revise {skill} and prepare one example of using it." for skill in skills]
    steps = [(("aptitude", "written test", "online test", "assessment"), "Take one timed mock that includes aptitude."),
             (("coding", "programming", "dsa"), "Solve two coding problems and explain your approach aloud."),
             (("group discussion", "gd"), "Practise one group discussion topic."),
             (("technical interview", "technical round"), "Finish one technical interview practice."),
             (("hr interview", "hr round"), "Finish one HR interview practice.")]
    found = [text for words, text in steps if any(mentions(word) for word in words)]
    out += found or ["Take one timed mock that includes aptitude.", "Finish one technical and one HR interview practice."]
    out.append("Check that your resume matches the posted role.")
    return out
