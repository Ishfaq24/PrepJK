// Source-checked snapshot, 2027-01-01. Keep independent of the draft generator.
// Topic labels summarize Annexure A, sections 2 and 3, Constable items 323 and 324.
// The 2025 Peace Prize is a dated international event, outside the listed award fields.
const references=new Map([
  ["How many principal organs did the UN Charter establish?",{"answer":"Six","section":"India GK","topic":"United Nations","source":"https://main.un.org/securitycouncil/en/content/what-security-council"}],
  ["Which UN organ has primary responsibility for international peace and security?",{"answer":"Security Council","section":"India GK","topic":"United Nations","source":"https://main.un.org/securitycouncil/en/content/what-security-council"}],
  ["Which pair consists entirely of permanent UN Security Council members?",{"answer":"France and China","section":"India GK","topic":"United Nations","source":"https://main.un.org/securitycouncil/en/content/current-members"}],
  ["Which body elects the non-permanent members of the UN Security Council?",{"answer":"General Assembly","section":"India GK","topic":"United Nations","source":"https://main.un.org/securitycouncil/en/content/current-members"}],
  ["How long is a regular elected term on the UN Security Council?",{"answer":"Two years","section":"India GK","topic":"United Nations","source":"https://main.un.org/securitycouncil/en/content/current-members"}],
  ["How many seats on the UN Security Council are non-permanent?",{"answer":"10","section":"India GK","topic":"United Nations","source":"https://main.un.org/securitycouncil/en/content/current-members"}],
  ["Which emperor commissioned the Taj Mahal?",{"answer":"Shah Jahan","section":"India GK","topic":"Famous places in India","source":"https://whc.unesco.org/en/list/252"}],
  ["Whose memory prompted the construction of the Taj Mahal?",{"answer":"Mumtaz Mahal","section":"India GK","topic":"Famous places in India","source":"https://whc.unesco.org/en/list/252"}],
  ["Which cave complex includes the Kailasa temple in Cave 16?",{"answer":"Ellora","section":"India GK","topic":"Famous places in India","source":"https://whc.unesco.org/en/list/243/"}],
  ["In which state are the Ellora Caves located?",{"answer":"Maharashtra","section":"India GK","topic":"Famous places in India","source":"https://whc.unesco.org/en/list/243/"}],
  ["Which religious tradition is absent from the three main cave groups at Ellora?",{"answer":"Sikhism","section":"India GK","topic":"Famous places in India","source":"https://whc.unesco.org/en/list/243/"}],
  ["Which fort belongs to the UNESCO Maratha Military Landscapes of India?",{"answer":"Raigad","section":"India GK","topic":"Famous places in India","source":"https://whc.unesco.org/en/list/1739/"}],
  ["How many component parts form the Maratha Military Landscapes of India World Heritage property?",{"answer":"12","section":"India GK","topic":"Famous places in India","source":"https://whc.unesco.org/en/list/1739/"}],
  ["Which Indian Buddhist site joined the UNESCO World Heritage List in 2026?",{"answer":"Sarnath","section":"India GK","topic":"National and international events","source":"https://whc.unesco.org/en/statesparties/in/"}],
  ["Which venue hosted the conclusion of the India AI Impact Summit 2026?",{"answer":"Bharat Mandapam","section":"India GK","topic":"National and international events","source":"https://www.pib.gov.in/PressReleasePage.aspx?PRID=2230952&lang=1&reg=1"}],
  ["Which team won the 2026 ICC Men's T20 World Cup?",{"answer":"India","section":"India GK","topic":"Sports","source":"https://www.pib.gov.in/PressReleasePage.aspx?PRID=2236755&lang=2&reg=48"}],
  ["Which capability did ISRO demonstrate with SDX-01 and SDX-02 on 16 January 2025?",{"answer":"Satellite docking","section":"India GK","topic":"Everyday science","source":"https://www.isro.gov.in/spadex_docking.html"}],
  ["Which agency partnered with ISRO on the NISAR satellite?",{"answer":"NASA","section":"India GK","topic":"Everyday science","source":"https://www.isro.gov.in/Mission_GSLVF16_NISAR.html"}],
  ["What does SAR stand for in NISAR?",{"answer":"Synthetic Aperture Radar","section":"India GK","topic":"Everyday science","source":"https://www.isro.gov.in/Mission_GSLVF16_NISAR.html"}],
  ["Which launch vehicle did ISRO designate for NISAR in July 2025?",{"answer":"GSLV-F16","section":"India GK","topic":"Everyday science","source":"https://www.isro.gov.in/Mission_GSLVF16_NISAR.html"}],
  ["Who received the 2025 Nobel Peace Prize?",{"answer":"Maria Corina Machado","section":"India GK","topic":"National and international events","source":"https://www.nobelprize.org/uploads/2025/10/press-peaceprize2025.pdf"}],
  ["The 2025 Nobel Peace Prize citation concerned democratic rights in which country?",{"answer":"Venezuela","section":"India GK","topic":"National and international events","source":"https://www.nobelprize.org/uploads/2025/10/press-peaceprize2025.pdf"}],
  ["Which planet lies between Earth and Jupiter in order from the Sun?",{"answer":"Mars","section":"India GK","topic":"Everyday science","source":"https://science.nasa.gov/solar-system/planets/"}],
  ["Which former ninth planet is now classified as a dwarf planet?",{"answer":"Pluto","section":"India GK","topic":"Everyday science","source":"https://science.nasa.gov/solar-system/planets/"}],
  ["Which sequence lists planets in increasing distance from the Sun?",{"answer":"Saturn, Uranus, Neptune","section":"India GK","topic":"Everyday science","source":"https://science.nasa.gov/solar-system/planets/"}],
  ["Which river is the main source of water for Wular Lake?",{"answer":"Jhelum","section":"J&K GK","topic":"Rivers and lakes","source":"https://divcomkashmir.jk.gov.in/tourist-place/wular-lake/"}],
  ["Which lake contains the island known as Zaina Lank?",{"answer":"Wular","section":"J&K GK","topic":"Rivers and lakes","source":"https://divcomkashmir.jk.gov.in/tourist-place/wular-lake/"}],
  ["Which stream flows through the Pahalgam resort area?",{"answer":"Lidder","section":"J&K GK","topic":"Rivers and lakes","source":"https://divcomkashmir.jk.gov.in/tourist-place/pahalgam/"}],
  ["In which district is Pahalgam located?",{"answer":"Anantnag","section":"J&K GK","topic":"Tourist destinations","source":"https://divcomkashmir.jk.gov.in/tourist-place/pahalgam/"}],
  ["Which Srinagar garden takes its name from a royal spring?",{"answer":"Chashma Shahi","section":"J&K GK","topic":"Historical places","source":"https://divcomkashmir.jk.gov.in/tourist-place/chashma-shahi/"}],
  ["Which Mughal governor built Chashma Shahi on imperial orders?",{"answer":"Ali Mardan Khan","section":"J&K GK","topic":"Historical places","source":"https://divcomkashmir.jk.gov.in/tourist-place/chashma-shahi/"}],
  ["Which river runs beside the Bagh-e-Bahu area of Jammu?",{"answer":"Tawi","section":"J&K GK","topic":"Rivers and lakes","source":"https://fisheries.jk.gov.in/Aquariums.htm"}],
  ["Which spice is identified in the Kishtwar district export plan as occupying about 202 hectares?",{"answer":"Saffron","section":"J&K GK","topic":"Crops","source":"https://jktpo.jk.gov.in/files/kishtwar_Export_Action_plans.pdf#page=12"}],
  ["Which bridge in Jammu and Kashmir is India's first cable-stayed railway bridge?",{"answer":"Anji","section":"J&K GK","topic":"Transport","source":"https://www.pmindia.gov.in/en/news_updates/pm-to-visit-jammu-and-kashmir-on-6th-june/"}],
  ["How high is the Chenab Rail Bridge above the river according to the PMO?",{"answer":"359 metres","section":"J&K GK","topic":"Transport","source":"https://www.pmindia.gov.in/en/news_updates/pm-to-visit-jammu-and-kashmir-on-6th-june/"}]
]);

export function gkReference(prompt){
  return references.get(prompt);
}
