# Chat Mail: how to connect it

Chat Mail gives every verified person one address (`name@jiichat.com`) and every checked business up to ten.
Everything is built. Until the steps below are done, mail between Chat Mail addresses works, and mail to and from Gmail and others waits.

![Chat Mail](screenshots/chat-mail.png)

## How it works

- **One mailbox at HostAfrica receives everything.** You do not make a mailbox for each person there.
- Every minute Jamii reads that mailbox, puts each mail in the right person's Chat Mail in Convex, and then removes it from the host. So the host never fills up.
- Mail for a name that nobody has stays at the host. Look there sometimes and delete it.
- Sending goes through the same mailbox, from the person's own address.

## Steps at HostAfrica

1. Buy the domain `jiichat.com` and an email or web hosting package for it.
2. In the control panel, make one mailbox, for example `post@jiichat.com`, with a long password and the biggest size offered. Its name must not be one a person could choose.
3. Set the **catch-all** (also called *default address*) of the domain to that mailbox.
4. DNS: keep the host's **MX** record, and switch on **SPF**, **DKIM** and **DMARC** in the panel. Without them Gmail puts your mail in Spam.
5. Ask support these three questions:
   - May the mailbox `post@` send **from other addresses of the same domain**? (Needed. Some hosts refuse it.)
   - How many emails may go out **per hour**?
   - Is the catch-all allowed on this package?

## Steps in Convex

Production deployment → Settings → Environment Variables. Never put these in the code or in a chat.

| Key | Value |
|---|---|
| `MAIL_HOST` | `mail.jiichat.com`, or the server name HostAfrica gives |
| `MAIL_USER` | `post@jiichat.com` |
| `MAIL_PASSWORD` | its password |
| `MAIL_HOUR_LIMIT` | a little under the number HostAfrica told you (200 when empty) |
| `MAIL_DOMAIN` | only if the domain is not `jiichat.com` |
| `MAIL_SMTP_PORT`, `MAIL_IMAP_PORT` | only if they are not 465 and 993 |

Then open **Owner → Chat Mail → Test the connection**, and send one mail to a Gmail address and answer it.

## "Unlimited"

Jamii sets no limit on how much a person keeps. Two real limits stay:

- **How many emails go out per hour** is the host's limit. Jamii waits for the next hour, it does not lose mail. When many people use it, move sending to a mail service made for volume: only the `MAIL_*` keys change.
- **Storage in Convex costs money** as it grows. Spam and the bin are emptied after 30 days.

One person can send to 100 people a day and a business to 500. This protects the domain: one spammer can get all of `jiichat.com` blocked.

## Safety already in place

- Mail is shown in a closed frame: programs in it cannot run, and pictures from the internet stay hidden until the person taps **Show**.
- A mail from outside that says it comes from `@jiichat.com` goes to Spam with a warning.
- Names such as admin, support, jamii, safaricom and m-pesa cannot be taken.
- An address never goes to somebody else, also after an account is closed.
