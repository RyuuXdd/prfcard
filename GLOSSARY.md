# prfcard

A single-seller storefront for purchasing pre-made *Epic Seven* profile cards delivered directly via in-game gifting.

## Language

**Profile Card**:
A single pre-made *Epic Seven* profile card design listed by the **Seller** with a watermarked preview, description, **Tags**, and independent fixed prices (**International** USD and **VietQR** VND), whose availability on each **Game Server** is determined by its active **Card Instances**.
_Avoid_: Product, item, template, listing

**Tag**:
A **Seller**-managed classification label attached to **Profile Cards** to organize categories and power storefront search and filtering.
_Avoid_: Category, badge, keyword

**Card Instance**:
One in-game creation of a **Profile Card** held by a specific **Holder Account** on a **Game Server**, holding at most 3 remaining **In-Game Gift** copies.
_Avoid_: Batch, slot, copy

**Server Stock**:
The total remaining **In-Game Gift** copies of a **Profile Card** available on a given **Game Server**, summed across all of its **Card Instances** on that server.
_Avoid_: Inventory, quota, slot

**Seller**:
The sole owner and administrator of the storefront who creates **Profile Cards**, performs **Refills**, reviews flagged payments, and fulfills **Order Items** via **In-Game Gift**.
_Avoid_: Admin, vendor, merchant, shop

**Buyer**:
An *Epic Seven* player who places an **Order** to receive one or more **Profile Cards** via **In-Game Gift**.
_Avoid_: User, client

**In-Game Gift**:
The manual delivery of a **Profile Card** inside *Epic Seven* from a **Holder Account** to the **Buyer** once both accounts are in-game friends on the same **Game Server**.
_Avoid_: Delivery, transfer, shipment

**Game Server**:
One of the six isolated *Epic Seven* servers (Asia, Global, Japan, Europe, Korea, Foundry) that restricts friend connections and **In-Game Gifts** strictly to players on the same server.
_Avoid_: Region, realm, shard

**Refill**:
Replenishing **Card Instance** stock (by recreating the **Profile Card** inside a **Holder Account** on a **Game Server**), restoring up to 3 **In-Game Gift** copies for that instance.
_Avoid_: Restock, reset

**Order**:
A purchase placed through a **Sales Channel** (either by a **Buyer** on the storefront or as a **Manual Order** by the **Seller**) containing one or more **Order Items**, locked unit prices, currency, payment status, and fulfillment progress.
_Avoid_: Purchase, ticket, request

**Manual Order**:
An **Order** created by the **Seller** for off-site sales (such as Discord DM international purchases) that starts in pending payment, uses **Stock Reservations** (with optional **Seller** extension), requires explicit payment confirmation, and counts toward revenue reporting.
_Avoid_: Offline order, custom entry, admin adjustment

**Sales Channel**:
The origin through which an **Order** was placed: `WEBSITE`, `DISCORD`, or `OTHER`.
_Avoid_: Source, platform, storefront

**Order Item**:
A single giftable copy within an **Order** for one **Profile Card** on a chosen **Game Server**, carrying its own **Buyer IGN** (with edit history), allocated **Card Instance** (and **Holder Account**), and independent **In-Game Gift** delivery status.
_Avoid_: Line item, cart entry

**Stock Reservation**:
A 15-minute atomic hold placed on a **Card Instance** gift slot when an **Order** awaits payment, preventing concurrent overselling; for **Manual Orders**, the **Seller** may manually extend the hold.
_Avoid_: Lock, cart hold, pending stock

**Payment Review**:
An **Order** state entered when a verified bank transfer cannot be automatically reconciled—because it occurred after the 15-minute expiry window, had a mismatched transfer amount, or conflicted with already-sold stock—requiring the **Seller** to decide whether to fulfill or issue a **Refund Record**.
_Avoid_: Disputed payment, orphan payment

**Refund Record**:
An immutable audit entry recorded by the **Seller** when refunding an **Order** or **Order Item**, storing the refund transaction reference and reflecting whether stock was restored based on actual fulfillment state.
_Avoid_: Chargeback, reversal note

**Buyer IGN**:
The **Buyer**'s *Epic Seven* in-game character name on a specific **Game Server**, used by the **Seller** to match or initiate friend requests and send the **In-Game Gift**.
_Avoid_: Username, player handle, account ID

**Holder Account**:
One of the **Seller**'s *Epic Seven* in-game accounts on a **Game Server** that holds one or more **Card Instances**; its in-game name is disclosed to the **Buyer** only after payment is confirmed.
_Avoid_: Seller IGN, mule account, alt account

**Order Tracking Link**:
An unauthenticated access link (or email plus order code lookup) allowing a guest **Buyer** to inspect **Order** status and fulfillment history without signing in.
_Avoid_: Receipt link, guest URL
