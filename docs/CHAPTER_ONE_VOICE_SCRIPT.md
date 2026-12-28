# GEC-ODYSSEY — Chapter One Screenplay & Voice Production Manifest

**Campaign:** *The Betrayal* (`दगाबाज़ी`)  
**Chapter:** Chapter One — *The Unknown Call* (`ch1_unknown_call`)  
**Source of Truth:** `src/story/chapterOneData.ts`, `src/story/characterRegistry.ts`, `src/audio/audioAssetRegistry.ts`

---

## Cast & Voice Profiles

| Character ID | Name | Role | Voice Profile |
| :--- | :--- | :--- | :--- |
| `char_protagonist` | **Kabir Mishra** | Protagonist · 3rd Year B.Tech CSE | Young adult male, grounded, calm under normal pressure, urgent when Meera is at risk |
| `char_unknown_caller` | **Unknown Caller** | Masked Voice Relay (`+91 ••••• •4819`) | Low-register male, curt, deliberate, slight phone/relay compression |
| `char_riya` | **Riya Kulkarni** | 3rd Year B.Tech CSE · Close Friend | Young adult female, warm/composed early on, tense and defensive under pressure, vulnerable in reveal |
| `char_vikram` | **Vikram Sahu** | Off-Campus Fixer | Low, abrasive, territorial, impatient |
| `char_meera` | **Meera Deshmukh** | 3rd Year B.Tech ECE · Kabir’s Partner | Young adult female, sharp, self-reliant, controlled and resolute |

**Audio Asset Convention:**  
Store localized/final recordings under `public/assets/audio/voice/ch1/` as mono `.ogg` (Opus, 44.1/48 kHz, 96–128 kbps):  
`public/assets/audio/voice/ch1/<speaker>_<scene>_<lineId>.ogg`

---

## Part I — Spoken Screenplay (All Scenes & Branches)

### Scene 1: `ch1_scene_campus_call` — *An Ordinary Afternoon*
**Trigger:** ~2.5 seconds after Chapter One begins on Administrative Plaza (`call_unknown_opening`), or later via **Phone Callback** on `contact_unknown` if initially declined/missed.  
**Dialogue Tree:** `dlg_unknown_call` (Phone Call)

| Order | Dialogue ID | Character | Emotion / Delivery | Spoken Line (EN) | Spoken Line (HI) | Expected Audio Filename | Registry `voiceAssetId` | Branch / Trigger |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `u1` | **Unknown Caller** | `tense` · Urgent, clipped, low voice on phone | "Don’t hang up, Kabir. Meera didn’t go to the library—she followed Vikram’s bike past East Highway to the Old Brick Kiln Yard." | "कॉल मत काटना, कबीर। मीरा लाइब्रेरी नहीं गई—वह विक्रम की बाइक के पीछे ईस्ट हाईवे के पुराने ईंट भट्ठे की तरफ गई है।" | `unknown_s1_u1.ogg` | `voice.ch1.unknown.01` | On answer (`call_unknown_opening`) or callback |
| 2 | `u2` | **Kabir Mishra** | `tense` · Startled, sharp questioning | "Who is this? How do you have my number—and where is Meera right now?" | "कौन बोल रहा है? तुम्हारे पास मेरा नंबर कैसे आया—और मीरा अभी कहाँ है?" | `kabir_s1_u2.ogg` | `voice.ch1.kabir.01` | Sequential |
| 3 | `u3` | **Unknown Caller** | `guarded` · Cold, warning | "Take a bike from the gate and get there before dark. And Kabir—if anyone from your circle asks where you’re headed, think twice before answering." | "गेट से बाइक लो और अंधेरे से पहले वहाँ पहुँचो। और हाँ—अगर तुम्हारे अपने सर्कल से कोई पूछे कि कहाँ जा रहे हो, तो सोच-समझकर जवाब देना।" | `unknown_s1_u3.ogg` | `voice.ch1.unknown.02` | Sequential (ends call, sets Kiln Yard waypoint) |

---

### Scene 2: `ch1_scene_travel` — *Beyond the Main Gate*
**Trigger:** Player exits campus past the Main Gate (`z > 95` or distance `> 105m` from origin) (`call_riya_travel`), or via **Phone Callback** on `contact_riya`.  
**Dialogue Tree:** `dlg_riya_travel_call` (Phone Call)

| Order | Dialogue ID | Character | Emotion / Delivery | Spoken Line (EN) | Spoken Line (HI) | Expected Audio Filename | Registry `voiceAssetId` | Branch / Trigger |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 4 | `r_l1` | **Riya Kulkarni** | `tense` · Breathless, feigning concern | "Kabir, thank god you picked up. Someone saw you tearing past the gate. Meera texted me twenty minutes ago—she said she’s in the North Annex Library." | "कबीर, शुक्र है तुमने कॉल उठाया। गेट पर किसी ने तुम्हें तेजी से निकलते देखा। मीरा ने मुझे बीस मिनट पहले मैसेज किया था—वह लाइब्रेरी में है।" | `riya_s2_r_l1.ogg` | `voice.ch1.riya.01` | On answer (`call_riya_travel`) |

#### Player Choice: `choice_travel_trust` (Silent Selection UI → Spoken Response by Riya)
- **Option A (`opt_tell_riya`):** *"Tell her the truth: 'Someone called about the Old Brick Kiln on East Highway.'"* (`riya_knows_location = true`, `trust_riya +1`)
- **Option B (`opt_deflect_riya`):** *"Keep it vague: 'Just sorting out a bike errand outside. Stay near the hostel.'"* (`riya_knows_location = false`, `trust_riya -1`, `caution +1`)

| Order | Dialogue ID | Character | Emotion / Delivery | Spoken Line (EN) | Spoken Line (HI) | Expected Audio Filename | Registry `voiceAssetId` | Branch / Trigger |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 5A | `rt1` | **Riya Kulkarni** | `guarded` · Slight hesitation, probing | "The old kiln past the highway curve? Wait—don’t go in alone, okay? Send me a pin, I’ll... I’ll figure out who’s behind that call." | "हाईवे मोड़ के पास वाला पुराना भट्ठा? रुको—अकेले अंदर मत जाना, ठीक है? मैं देखती हूँ कॉल किसका था।" | `riya_s2_rt1.ogg` | *(unassigned)* | Branch A (`opt_tell_riya`) |
| 5B | `rd1` | **Riya Kulkarni** | `tense` · Clipped, slightly defensive | "You’re hiding something, Kabir. Fine—just don’t ignore me if things go sideways." | "तुम कुछ छिपा रहे हो, कबीर। ठीक है—बस अगर बात बिगड़े तो मुझे बताना जरूर।" | `riya_s2_rd1.ogg` | *(unassigned)* | Branch B (`opt_deflect_riya`) |

---

### Scene 3: `ch1_scene_kiln_investigation` — *The Old Brick Kiln Yard*

#### 3A. Pre-Dialogue Cinematic (`cin_kiln_confrontation`)
**Trigger:** Player approaches Vikram Sahu (`[300, 0, 25]`) on foot and presses `E`.

| Order | Dialogue ID | Character | Emotion / Delivery | Spoken Line (EN) | Spoken Line (HI) | Expected Audio Filename | Registry `voiceAssetId` | Branch / Trigger |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 6 | `shot_kiln_ots` | **Vikram Sahu** | `guarded` · Flat, warning | "You shouldn’t have followed a burner call out here, Kabir." | "तुम्हें एक अनजान कॉल के पीछे यहाँ नहीं आना चाहिए था, कबीर।" | `vikram_s3_shot_ots.ogg` | *(unassigned)* | Cinematic shot 2 (`cin_kiln_confrontation`) |

#### 3B. Confrontation Dialogue (`dlg_vikram_confrontation`)
**Trigger:** Immediately follows `cin_kiln_confrontation` (or directly if cinematic skipped).

| Order | Dialogue ID | Character | Emotion / Delivery | Spoken Line (EN) | Spoken Line (HI) | Expected Audio Filename | Registry `voiceAssetId` | Branch / Trigger |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 7 | `vl1` | **Vikram Sahu** | `guarded` · Hard, dismissive | "Turn that headlight off, college boy. You took the wrong exit off the highway." | "हेडलाइट बंद कर, कॉलेज बॉय। तू हाईवे से गलत मोड़ पर उतर आया है।" | `vikram_s3_vl1.ogg` | *(unassigned)* | Entry node `v1` |
| 8 | `vl2` | **Kabir Mishra** | `determined` · Firm, controlled | "Where is Meera, Vikram? I’m not leaving this yard until I hear it from her." | "मीरा कहाँ है, विक्रम? जब तक उससे बात न हो जाए, मैं यहाँ से नहीं जा रहा।" | `kabir_s3_vl2.ogg` | *(unassigned)* | Sequential |

#### Player Choice: Confrontation Approach (Node `v1` → Transitions to Combat `enc_vikram_kiln`)
- **Option A (`opt_press_ledger`):** *"Show the singed ledger sheet: 'We know about the portal credentials.'"* (**Condition:** `clue_meera_lanyard` discovered; `composure +1`)
- **Option B (`opt_reason_vikram`):** *"'Let her walk out right now and nobody has to escalate this.'"* (`composure +1`)
- **Option C (`opt_demand_vikram`):** *"'Step aside before I make you move.'"*

| Order | Dialogue ID | Character | Emotion / Delivery | Spoken Line (EN) | Spoken Line (HI) | Expected Audio Filename | Registry `voiceAssetId` | Branch / Trigger |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 9A | `vled1` | **Vikram Sahu** | `angry` · Sharp, cornered | "So your friend really did pull pages from my bag. That just means neither of you walks out with that paper." | "तो उसने सच में मेरे बैग से पन्ने निकाले थे। अब तुम दोनों में से कोई यह कागज़ बाहर नहीं ले जाएगा।" | `vikram_s3_vled1.ogg` | *(unassigned)* | Branch A (`opt_press_ledger`, requires `clue_meera_lanyard`) |
| 9B | `vr1` | **Vikram Sahu** | `tense` · Irritated, revealing | "Your girl didn’t wait for anyone to 'let' her walk—she bolted out the back latch ten minutes ago. What I want is the drive she took." | "तेरी दोस्त किसी की इजाज़त का इंतज़ार नहीं कर रही थी—दस मिनट पहले पीछे से निकल गई। मुझे बस वह ड्राइव चाहिए जो वह ले गई।" | `vikram_s3_vr1.ogg` | *(unassigned)* | Branch B (`opt_reason_vikram`) |
| 9C | `vd1` | **Vikram Sahu** | `angry` · Mocking, hostile | "Bold talk for someone who walked straight into a dark yard without checking who sent him." | "बिना सोचे-समझे अंधेरे यार्ड में आ गए, अब बड़ी बातें मत करो।" | `vikram_s3_vd1.ogg` | *(unassigned)* | Branch C (`opt_demand_vikram`) |

---

### Scene 4: `ch1_scene_combat` — *No Way Around It*
- **Encounter:** `enc_vikram_kiln` (Kabir vs. Vikram Sahu).
- **Spoken Lines:** None. Uses M6 hand-to-hand combat SFX only (`audioManager.playCombatEffect`).

---

### Scene 5: `ch1_scene_aftermath` — *The Familiar Footsteps*
**Trigger:** Immediately follows `cin_betrayal_reveal` after defeating Vikram Sahu.  
**Dialogue Tree:** `dlg_betrayal_reveal`

| Order | Dialogue ID | Character | Emotion / Delivery | Spoken Line (EN) | Spoken Line (HI) | Expected Audio Filename | Registry `voiceAssetId` | Branch / Trigger |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 10 | `bl_meera_1` | **Meera Deshmukh** | `determined` · Steady, cutting through the tension | "Kabir—stop. Look at who just walked in before you say a word." | "कबीर—रुको। कुछ भी बोलने से पहले देखो यहाँ कौन आया है।" | `meera_s5_bl_meera_1.ogg` | *(unassigned)* | Entry node `b_branch_check` |
| 11 | `bl_vikram_1` | **Vikram Sahu** | `angry` · Breathless, accusing | "You told me you sent him to the library decoy, Riya! Why did he show up straight at the kiln?" | "तुमने कहा था तुमने उसे लाइब्रेरी वाले झांसे में भेज दिया है, रिया! फिर वह सीधे भट्ठे पर कैसे आ गया?" | `vikram_s5_bl_vikram_1.ogg` | *(unassigned)* | Sequential |

#### Conditional Recall Choice (Only the matching option is displayed)
- **If `riya_knows_location == true` (`opt_recall_told`):** *"I told you on the highway, Riya. And you used that to warn him."*
- **If `riya_knows_location == false` (`opt_recall_deflected`):** *"Good thing I didn’t tell you where I was going on the phone, Riya."*

| Order | Dialogue ID | Character | Emotion / Delivery | Spoken Line (EN) | Spoken Line (HI) | Expected Audio Filename | Registry `voiceAssetId` | Branch / Trigger |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 12 | `bl_riya_1` | **Riya Kulkarni** | `vulnerable` · Shaken, pleading | "I didn’t want Vikram to touch either of you! They have my brother’s scholarship bond papers—if Meera uploads that drive before I buy time, they’ll ruin my family." | "मैं नहीं चाहती थी कि विक्रम तुम दोनों को छुए! उनके पास मेरे भाई के स्कॉलरशिप बॉन्ड के कागज़ हैं—अगर मीरा ने अभी वह ड्राइव अपलोड कर दी, तो वे मेरे परिवार को बर्बाद कर देंगे।" | `riya_s5_bl_riya_1.ogg` | *(unassigned)* | Node `b_riya_explain` |
| 13 | `bl_meera_2` | **Meera Deshmukh** | `tense` · Hurt, incisive | "So you pinged my hostel location to Vikram instead of telling us? Kabir, I stayed behind the shed to see who showed up. Now we both know." | "तो तुमने हमें बताने के बजाय मेरी लोकेशन विक्रम को भेज दी? कबीर, मैं शेड के पीछे इसलिए रुकी थी ताकि देख सकूँ कौन आता है। अब हम दोनों ने देख लिया।" | `meera_s5_bl_meera_2.ogg` | *(unassigned)* | Sequential |

#### Player Choice: Response to Riya (Node `b_riya_explain`)
- **Option A (`opt_press_handler`):** *"Ask Riya: 'Who is holding those papers over you? Give us a name.'"* (`riya_confessed_handler = true`, `trust_riya +1`)
- **Option B (`opt_stand_with_meera`):** *"Stand with Meera: 'We’re done trusting half-truths, Riya. Stay out of our way.'"* (`bond_meera +2`, `trust_riya -2`)

| Order | Dialogue ID | Character | Emotion / Delivery | Spoken Line (EN) | Spoken Line (HI) | Expected Audio Filename | Registry `voiceAssetId` | Branch / Trigger |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 14 | `bl_riya_2` | **Riya Kulkarni** | `shocked` · Alarmed, looking down at her phone | "Look at my screen—someone from the campus server just pinged Vikram’s burner ID. Whoever made that Unknown Call isn’t on our side either. They meet at North Ridge Chowk at midnight." | "मेरी स्क्रीन देखो—कैंपस सर्वर से किसी ने अभी विक्रम के बर्नर आईडी को पिंग किया है। जिसने वह अनजान कॉल किया था, वह भी हमारे पक्ष में नहीं है। रात बारह बजे नॉर्थ रिज चौक पर मीटिंग है।" | `riya_s5_bl_riya_2.ogg` | *(unassigned)* | Node `b_cliffhanger` |
| 15 | `bl_meera_3` | **Meera Deshmukh** | `determined` · Focused, looking to Kabir | "I have the encrypted drive, and Vikram’s boss now knows Kabir’s face. We can’t walk back onto campus blind—how are we playing tonight, Kabir?" | "मेरे पास एन्क्रिप्टेड ड्राइव है, और उनके बॉस को अब कबीर का चेहरा पता है। हम बिना योजना के कैंपस वापस नहीं जा सकते—आज रात क्या करना है, कबीर?" | `meera_s5_bl_meera_3.ogg` | *(unassigned)* | Sequential |

#### Final Chapter One Decision (Silent UI Selection → Completes Chapter One)
- **Option 1 (`opt_lead_drive`):** *"Decrypt the drive with Meera in Lab G-02 first."* (`ch1_next_lead = 'decrypt_drive'`)
- **Option 2 (`opt_lead_ridge`):** *"Stake out North Ridge Chowk before midnight."* (`ch1_next_lead = 'stakeout_ridge'`)
- **Option 3 (`opt_lead_riya`):** *"Use Riya’s inside link to trace the Unknown Caller."* (`ch1_next_lead = 'trace_caller'`)

---

## Part II — Silent Phone Text Messages & System Alerts
*(No voice-over required; displayed in `PhoneOverlay.tsx` and SMS notification banner.)*

| Message ID | Contact | Timestamp | Trigger | Text (EN) | Text (HI) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `msg_riya_opening` | Riya Kulkarni | `16:18` | Scene 1 entry | "Sinha sir wrapped lab early. Are you near the plaza or heading back to hostel?" | "सिन्हा सर ने लैब जल्दी छोड़ दी। प्लाज़ा के पास हो या हॉस्टल जा रहे हो?" |
| `msg_unknown_fallback` | Unknown Number | `16:21` | `call_unknown_opening` declined or timed out | "You ignored the ring. Listen—Meera followed Vikram’s bike past East Highway to the Old Brick Kiln Yard. Pin attached. Don’t tell anyone at campus where you’re going." | "कॉल मत काटो। मीरा विक्रम की बाइक के पीछे ईस्ट हाईवे के पास पुराने ईंट भट्ठे तक गई है। लोकेशन भेज रहा हूँ—कैंपस में किसी को मत बताना।" |
| `msg_riya_travel_ping` | Riya Kulkarni | `16:26` | Defined in data (available for travel trigger) | "Wait—guard at the gate said you took off in a hurry. Where are you going? Pick up." | "सुनो—गेट के गार्ड ने बताया तुम जल्दी में निकले हो। कहाँ जा रहे हो? कॉल उठाओ।" |
| `msg_riya_travel_missed` | Riya Kulkarni | `16:27` | `call_riya_travel` declined or timed out | "Kabir, Meera texted me earlier saying she was heading to the North Annex Library. Turn around if you’re on the highway." | "कबीर, मीरा ने मुझे पहले मैसेज किया था कि वह लाइब्रेरी जा रही है। अगर हाईवे पर हो तो वापस आ जाओ।" |
| `msg_meera_fragment` | Meera Deshmukh | `16:29` | Crossing east (`x > 125`) during Scene 2 | "If my phone drops—I got the ledger photo from Vikram’s bag. Don’t trust the library message. Someone here knows my live—" | "अगर फोन बंद हो जाए—मैंने विक्रम के बैग से लेज़र की फोटो ले ली है। लाइब्रेरी वाले मैसेज पर भरोसा मत करना। यहाँ किसी को मेरी लाइव—" |
| `msg_callback_meera_busy` | Meera Deshmukh *(system)* | `Now` | Callback attempt to Meera | "Line busy / low signal near East Highway. Last ping: Old Brick Kiln Yard." | "नेटवर्क कमजोर है। अंतिम लोकेशन: पुराना ईंट भट्ठा परिसर।" |

---

## Part III — Non-Spoken Cinematic Subtitles & Location Cards
*(Descriptive/location titles shown in `CinematicOverlay.tsx`; not spoken character dialogue.)*

| Sequence | Shot ID | Duration | Subtitle (EN) | Subtitle (HI) |
| :--- | :--- | :---: | :--- | :--- |
| `cin_kiln_confrontation` | `shot_kiln_est` | `2.8s` | "Old Brick Kiln Yard — East Highway" | "पुराना ईंट भट्ठा परिसर — ईस्ट हाईवे" |
| `cin_betrayal_reveal` | `shot_rev_1` | `3.0s` | "Footsteps cross the gravel—Riya steps out into the dusk light." | "कदमों की आवाज़ आती है—रिया धुंधलके में सामने आती है।" |
| `cin_betrayal_reveal` | `shot_rev_2` | `3.2s` | "Meera emerges from behind the kiln shed—unharmed, holding Vikram’s encrypted drive." | "मीरा शेड के पीछे से बाहर आती है—सही-सलामत, और उसके हाथ में विक्रम की ड्राइव है।" |

---

## Part IV — Gameplay Objectives, Clues & UI Prompts

### Story Objectives
- `obj_ch1_answer_call`: **Answer the incoming call ([P] Phone)** — *"Press Y to answer or open your phone with P to check missed calls."*
- `obj_ch1_mount_vehicle`: **Take a motorcycle or car near the Main Gate** — *"Walk up to any parked motorcycle or car near the gate and press E."*
- `obj_ch1_reach_kiln`: **Drive to the Old Brick Kiln Yard (East Highway)** — *"Exit the Main Gate south to the State Highway, turn east, then turn in just before East Outpost."*
- `obj_ch1_inspect_clue`: **Check the dropped lanyard near the kiln shed** — *"Dismount safely and inspect the glint near the brick kiln shed ([E])."*
- `obj_ch1_confront_vikram`: **Confront Vikram Sahu** — *"Approach Vikram by the yard clearing and press E to speak."*
- `obj_ch1_defeat_vikram`: **Subdue Vikram Sahu (U/I/O Attack · B Guard · K Dodge)** — *"Watch his heavy swing, guard with B or dodge with K, and counter with U/I/O."*
- `obj_ch1_aftermath_decision`: **Speak with Meera and Riya** — *"Choose how to respond after the revelation."*

### Inspectable Clues (Old Brick Kiln Yard)
- `clue_meera_lanyard` — **Meera’s ECE Lanyard & Singed Ledger Sheet**: *"Half-burned coaching-portal test-credential log. Three campus student IDs are circled—and one phone extension matches Riya’s hostel wing."*
- `clue_vikram_crate` — **Discarded Burner SIM Sleeve**: *"Pre-activated SIM bought outside Sheikhpura market—same prefix as the Unknown Call that brought you here."*

---

## Part V — Voice Recording Checklist (18 Spoken Lines Total)

| # | Line ID | Speaker | Audio Filename | `voiceAssetId` |
| :---: | :--- | :--- | :--- | :--- |
| 1 | `u1` | Unknown Caller | `unknown_s1_u1.ogg` | `voice.ch1.unknown.01` |
| 2 | `u2` | Kabir Mishra | `kabir_s1_u2.ogg` | `voice.ch1.kabir.01` |
| 3 | `u3` | Unknown Caller | `unknown_s1_u3.ogg` | `voice.ch1.unknown.02` |
| 4 | `r_l1` | Riya Kulkarni | `riya_s2_r_l1.ogg` | `voice.ch1.riya.01` |
| 5 | `rt1` | Riya Kulkarni | `riya_s2_rt1.ogg` | *(add `voice.ch1.riya.02` on integration)* |
| 6 | `rd1` | Riya Kulkarni | `riya_s2_rd1.ogg` | *(add `voice.ch1.riya.03` on integration)* |
| 7 | `shot_kiln_ots` | Vikram Sahu | `vikram_s3_shot_ots.ogg` | *(add `voice.ch1.vikram.00` on integration)* |
| 8 | `vl1` | Vikram Sahu | `vikram_s3_vl1.ogg` | *(add `voice.ch1.vikram.01` on integration)* |
| 9 | `vl2` | Kabir Mishra | `kabir_s3_vl2.ogg` | *(add `voice.ch1.kabir.02` on integration)* |
| 10 | `vled1` | Vikram Sahu | `vikram_s3_vled1.ogg` | *(add `voice.ch1.vikram.02` on integration)* |
| 11 | `vr1` | Vikram Sahu | `vikram_s3_vr1.ogg` | *(add `voice.ch1.vikram.03` on integration)* |
| 12 | `vd1` | Vikram Sahu | `vikram_s3_vd1.ogg` | *(add `voice.ch1.vikram.04` on integration)* |
| 13 | `bl_meera_1` | Meera Deshmukh | `meera_s5_bl_meera_1.ogg` | *(add `voice.ch1.meera.01` on integration)* |
| 14 | `bl_vikram_1` | Vikram Sahu | `vikram_s5_bl_vikram_1.ogg` | *(add `voice.ch1.vikram.05` on integration)* |
| 15 | `bl_riya_1` | Riya Kulkarni | `riya_s5_bl_riya_1.ogg` | *(add `voice.ch1.riya.04` on integration)* |
| 16 | `bl_meera_2` | Meera Deshmukh | `meera_s5_bl_meera_2.ogg` | *(add `voice.ch1.meera.02` on integration)* |
| 17 | `bl_riya_2` | Riya Kulkarni | `riya_s5_bl_riya_2.ogg` | *(add `voice.ch1.riya.05` on integration)* |
| 18 | `bl_meera_3` | Meera Deshmukh | `meera_s5_bl_meera_3.ogg` | *(add `voice.ch1.meera.03` on integration)* |

*(Note: 18 spoken audio files total across all branches: Kabir × 2, Unknown Caller × 2, Riya × 5, Vikram × 6, Meera × 3.)*
