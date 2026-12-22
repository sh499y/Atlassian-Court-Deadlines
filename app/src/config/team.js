// Demo law firm (generated from samples/demo_team.json, all people fictional).
// In the crunch version the firm configuration lives in code; a settings page
// (Forge storage) would replace this file.
//
// jira_user: the Jira account that receives this person's tasks. On the demo site we
// map the fictional lawyers to the site's sample users; on any other site the app
// looks for a user with the person's own name, and leaves the task unassigned
// (with the person and reason in the task) if there is none.

export const TEAM = {
  "_about": "Fictional law firm for the demo. All people are fictional. Emails are Gmail plus-aliases of the test Gmail: replace {gmail} with its local part, e.g. kancelaria.demo.xxx. Matters match the letters in samples/court/ so every assignment rule has a case in the demo.",
  "firm": {
    "name": "Testowa & Partners Law Firm",
    "name_pl": "Kancelaria Radców Prawnych Testowa i Wspólnicy sp.k.",
    "timezone": "Europe/Warsaw"
  },
  "practice_areas": [
    {
      "key": "civil",
      "name": "Civil litigation",
      "case_prefixes": [
        "C",
        "Nc",
        "Ns",
        "Co"
      ]
    },
    {
      "key": "commercial",
      "name": "Commercial litigation",
      "case_prefixes": [
        "GC",
        "GNc",
        "GU"
      ]
    },
    {
      "key": "family",
      "name": "Family",
      "case_prefixes": [
        "RC",
        "RNs"
      ]
    }
  ],
  "staff": [
    {
      "key": "partner",
      "jira_user": "Alana Grant",
      "name": "Maria Kowalska",
      "role": "partner",
      "email": "{gmail}+partner@gmail.com",
      "areas": [
        "civil",
        "commercial",
        "family"
      ],
      "deputy": null,
      "absences": [],
      "takes_new_matters": false,
      "notes": "Receives escalations (T-1 and overdue). Fallback when no deputy is available."
    },
    {
      "key": "kasia",
      "jira_user": "Cassi Owens",
      "name": "Kasia Nowak",
      "role": "lawyer",
      "email": "{gmail}+kasia@gmail.com",
      "areas": [
        "civil",
        "family"
      ],
      "deputy": "ania",
      "absences": [],
      "takes_new_matters": true
    },
    {
      "key": "tomek",
      "jira_user": "Mitch Davis",
      "name": "Tomek Zieliński",
      "role": "lawyer",
      "email": "{gmail}+tomek@gmail.com",
      "areas": [
        "commercial",
        "civil"
      ],
      "deputy": "ania",
      "absences": [
        {
          "from": "2026-12-14",
          "to": "2027-01-03",
          "reason": "leave",
          "label": "on leave until 4.01"
        }
      ],
      "takes_new_matters": true
    },
    {
      "key": "ania",
      "jira_user": "Ada Isadora",
      "name": "Ania Wiśniewska",
      "role": "lawyer",
      "email": "{gmail}+ania@gmail.com",
      "areas": [
        "commercial",
        "civil"
      ],
      "deputy": "kasia",
      "absences": [],
      "takes_new_matters": true
    },
    {
      "key": "trainee",
      "name": "Olek Kamiński",
      "role": "trainee",
      "email": "{gmail}+trainee@gmail.com",
      "areas": [
        "civil"
      ],
      "deputy": "kasia",
      "absences": [],
      "takes_new_matters": false,
      "notes": "Optional: only if the plan allows a 5th user. Helps on tasks, never the owner."
    }
  ],
  "matters": [
    {
      "case_number": "I Nc 77/26",
      "title": "Pożyczki Wymyślone v. Jan Przykładowy (payment order)",
      "client": "Jan Przykładowy",
      "area": "civil",
      "owner": "kasia"
    },
    {
      "case_number": "I C 123/26",
      "title": "Ewa Testowa v. Model Housing Cooperative",
      "client": "Ewa Testowa",
      "area": "civil",
      "owner": "kasia"
    },
    {
      "case_number": "V GNc 310/26",
      "title": "Imaginary Wholesale v. Test Bakery (promissory note)",
      "client": "Test Bakery Ltd",
      "area": "commercial",
      "owner": "ania"
    },
    {
      "case_number": "II Ns 58/26",
      "title": "Adam Wzorcowy – interim relief",
      "client": "Adam Wzorcowy",
      "area": "civil",
      "owner": "ania"
    },
    {
      "case_number": "X GC 45/26",
      "title": "Example Construction v. Testbud (PLN 182,000)",
      "client": "Testbud Ltd",
      "area": "commercial",
      "owner": "tomek"
    },
    {
      "case_number": "I C 98/26",
      "title": "Karolina Próbna v. Imaginary Insurance (damages)",
      "client": "Karolina Próbna",
      "area": "civil",
      "owner": "tomek"
    }
  ],
  "trusted_senders": [
    {
      "pattern": "*@so-przykladowo.example",
      "kind": "court"
    },
    {
      "pattern": "*@sr-przykladowo.example",
      "kind": "court"
    },
    {
      "pattern": "jan.przykladowy@example.com",
      "kind": "client"
    },
    {
      "pattern": "ewa.testowa@example.org",
      "kind": "client"
    },
    {
      "pattern": "adam.wzorcowy@example.com",
      "kind": "client"
    },
    {
      "pattern": "sekretariat@kancelaria-testowa.example",
      "kind": "staff"
    }
  ]
};
