## Summary

Two scenarios show the saved reply for delayed orders with the **new support hours**, and with the **day on which support is closed**.

### scenario-1: Read the new hours

Intro: Support is now open longer. The saved reply for delayed orders shows the new hours.

Starting state: the support member `sam@example.com` signs in with a password. The account is in the support team, which has the saved reply for delayed orders. The list of saved replies is open.

| Step | Action | What the viewer sees | Screen |
|---|---|---|---|
| 1 | Open the saved reply for delayed orders. | The reply lists the support hours as 8:00 to 20:00. | `delayed-order-reply` |
| 2 | Read the sentence after the hours. | The hours apply every day, on weekends and public holidays too. | `delayed-order-reply` |

Shows: ac-1, ac-2

### scenario-2: Read the closed day

Intro: Support is closed on one day in December. The saved reply names that day.

Starting state: the support member `sam@example.com` signs in with a password. The account is in the support team, which has the saved reply for delayed orders. The list of saved replies is open.

| Step | Action | What the viewer sees | Screen |
|---|---|---|---|
| 1 | Open the saved reply for delayed orders. | The reply states that support is closed on 25 December. | `delayed-order-reply` |

Shows: ac-3
