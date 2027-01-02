# Workspace guide

## Layout

The sidebar holds the account switcher, the Mail / Calendar switch, Compose, mailboxes (Trash, Spam and Muted under **More**), Gmail labels and saved searches. Ask Dumka, People, Activity and Settings sit at its foot, with sync status above them. Choosing a label lists its conversations. Settings → General → Sidebar switches between the tinted and the plain sidebar.

The conversation list keeps one width whether or not a conversation is open. Below 1000 px an open conversation replaces the list.

## Inbox groups

The inbox shows four groups: **Needs you**, **People**, **Updates** and **Low priority**. They present the eight underlying decisions (`shared/inboxGroups.ts`); stored decisions, sender rules and notifications are unchanged.

- Needs you holds replies the AI expects, pending invitations, security notices from the last day and, without AI sorting, recent mail from people whose opening lines ask for something. Older invitations and security notices move to Updates.
- Long groups show their newest rows and **Show more**. Unread mail from people is never hidden that way.
- Low priority starts collapsed. **Archive** opens it for review first and then archives the checked routine mail as one undoable batch. **Unsubscribe** lets you pick senders. Mail from people, security notices and invitations never join a group action.
- The group label above a conversation (or `V`) explains why it is there and moves it.
- View options switch to one chronological list and filter by unread or files.

## Find a document and its conversation

**Recent files** above the list shows the latest attachments from the conversations shown, each with the date and time of its message. With `from:john` it lists John's files; another participant's attachments stay in the conversation. Calendar invitations and small embedded images are left out.

Choosing a file previews it beside the list. **See all** browses up to 240 files by period and type. Images and text files up to 2 MiB preview in place; other formats, including PDFs, open in the system viewer or can be saved. The top search results show the matching excerpt and open at that message.

While older mail is indexed, the sidebar shows the status. During search, **Partial results** means older messages may be missing. Activity has the details and resumes paused indexing.

## Read and reply

Long conversations open with their summary expanded. A point links to its likely source message when the wording matches clearly.

Above the messages Dumka may show a deadline addressed to you and proposed meeting times with your availability. These come from local text matching, mostly English wording, and work without AI. **Accept**, **Decline** and the quick replies only fill the reply editor. Nothing is sent until you send it.

**Block time** checks availability in the conversation's account. Review the proposed time, calendar and event title before adding a hold. This creates a calendar event without guests. Anyone with access to that calendar may see its title, which includes the subject. Removing a hold checks event identity and version before deletion. Events marked free and declined events are not conflicts.

## Waiting

Waiting lists sent mail that asked for something and has had no answer for the configured time, plus sent mail with a reminder ahead. **Follow up** prepares a reply and **Stop waiting** removes the conversation from the list.

## Ask Dumka and the side panel

The side panel holds Ask Dumka, the contact and the day's schedule. Ask Dumka works in Mail and Calendar. Choose **This conversation** or **All mail**; search and calendar tools use the permitted accounts in that scope. Review the sources before relying on an answer. Changing access can stop new requests but cannot recall text already sent to a provider.

## Automation

- **Activity** lists mail archived by sender rules with a way to bring it back, scheduled sends, your recent actions and each account's permissions.
- Use Drafts or Activity to cancel a future Send later message and keep the draft. The local queue checks the schedule and draft version together. An action already claimed for delivery, a retry with uncertain delivery or a changed draft cannot be cancelled this way.
- Settings has eight pages. Existing mail rules that forward or auto-reply remain manageable; new ones are no longer offered.
