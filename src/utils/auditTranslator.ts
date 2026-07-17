/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// Offline safe safety dictionary for titles, root causes, corrective and preventive actions
const auditTranslations: Record<string, Record<string, string>> = {
  hi: {
    // Categories
    "Safety Hazards": "सुरक्षा खतरे",
    "Maintenance Requests": "रखरखाव अनुरोध",
    "Quality Issues": "गुणवत्ता के मुद्दे",
    "Facility Issues": "सुविधा संबंधी समस्याएं",

    // Risk Levels
    "Low": "निम्न",
    "Moderate": "मध्यम",
    "High": "उच्च",
    "Critical": "गंभीर",

    // Titles
    "Materials stored beyond designated yellow boundary": "सामग्री निर्दिष्ट पीली सीमा से बाहर रखी गई है",
    "Housekeeping and safety violation detected. Materials stored beyond designated yellow boundary.": "हाउसकीपिंग और सुरक्षा उल्लंघन का पता चला। सामग्री निर्दिष्ट पीली सीमा से बाहर रखी गई है।",
    " walkway obstruction - cargo beyond safety line boundary": "मार्ग अवरोध - सुरक्षा रेखा सीमा से बाहर रखा हुआ कार्गो",
    "Machinery lubricating oil leakage on high-traffic floor": "व्यस्त फर्श पर मशीन चिकनाई तेल का रिसाव",
    "Disposal bins blocking major critical assembly exit route": "आपातकालीन निकास गलियारे में कचरा पेटियाँ और सॉर्टिंग गाड़ियाँ अवरुद्ध",
    "Cutting band knife fly-pulley operating without protective housing": "सुरक्षात्मक कवर के बिना चल रहे धातु काटने वाले यंत्र के बेल्ट ड्राइव",
    "Automated lockstitch bar-tack servo board signal error": "सिलाई लाइन पर कंप्यूटर नियंत्रित बार-टैकिंग इकाई में इलेक्ट्रॉनिक खराबी",
    "Pneumatic manifold pressure release from broken quick coupler": "सिलाई लाइन के वायवीय मैनिफोल्ड के ढीले कपलर से उच्च दबाव वायु रिसाव",
    "Frayed heater power cord exposing double phase high amp wiring": "भाप आयरन के केबल पर उजागर विद्युत तार - गंभीर खतरा",
    "Operators working metal band knives with unprotected fingers": "ऑपरेटर बिना सुरक्षात्मक स्टील-मेश ग्लव्स के काटने वाले ब्लेड पर काम कर रहे हैं",
    "Open methyl ethyl ketone stain remover drum in washing bay": "धुलाई क्षेत्र में विलायक क्लीनर ड्रम का खुला होना - हानिकारक वाष्प खतरा",
    "Fabric cartons stacked beyond max overhead safety height threshold": "अधिकतम सुरक्षित ऊंचाई से बहुत अधिक ऊंचाई पर कार्टन का असुरक्षित ढेर",
    "Reported Industrial Deviation": "औद्योगिक विचलन की रिपोर्ट की गई",
    "Custom safety audit issue reported": "कस्टम सुरक्षा ऑडिट समस्या की रिपोर्ट की गई",
    "Lubricant oil spill causing pedestrian hazard": "चिकनाई तेल का रिसाव पैदल चलने वालों के लिए खतरा पैदा करता है",
    "Exposed electrical hazard under workstation frame": "वर्कस्टेशन फ्रेम के तहत खुला विद्युत खतरा",

    // Root Causes
    "Lack of active floor inspection during peak operations resulting in fabric material boxes overflowing yellow walkway markings.": "व्यस्त परिचालन के दौरान फर्श पर सक्रिय निरीक्षण की कमी के कारण कपड़े की सामग्री के बक्से पीली सीमा के मार्ग से बाहर निकल गए।",
    "Lack of designated holding zones during high-throughput logistics shifts and neglect of walkway clearance rules.": "उच्च परिचालन रसद पारियों के दौरान निर्दिष्ट होल्डिंग क्षेत्रों की कमी और वॉकवे क्लीयरेंस नियमों की उपेक्षा।",
    "Failed gasket seal on lockstitch head motor leaking pressure fluid onto structural flooring.": "लॉकस्टिच मशीन के हेड मोटर पर दोषपूर्ण गैसकेट सील के कारण फर्श पर दबाव द्रव का रिसाव होना।",
    "Failure to enforce exit corridor boundaries, letting cleaning crews dump bins inappropriately.": "निकास गलियारे की सीमाओं को सख्ती से लागू करने में विफलता, जिससे सफाई दल कचरा रख देता था।",
    "Operator forgot to screw back the protective shield after emergency blade adjustment.": "ब्लेड समायोजन के बाद ऑपरेटर सुरक्षात्मक शील्ड को वापस कसना और बंद करना भूल गया।",
    "Sudden voltage fluctuation damaging the secondary power transistor of the inverter module.": "वोल्टेज के अचानक उतार-चढ़ाव से इन्वर्टर मॉड्यूल के मुख्य नियंत्रण बोर्ड को क्षति पहुँचना।",
    "Wear and tear degradation of internal nitrile sealing O-ring due to frequent tooling detachment.": "संपीड़ित हवा के कपलर को बार-बार निकालने और लगाने के कारण आंतरिक रबर ओ-रिंग का घिस जाना।",
    "Repetitive mechanical dragging of heavy industrial irons over metal board railings leading to insulation failure.": "बोर्ड पर भारी औद्योगिक प्रेस को बार-बार खींचने और रगड़ने के कारण केबल का सुरक्षा आवरण टूट जाना।",
    "Lack of active safety training and supervisor override, claiming glove decreases cutting speed hand response.": "सुरक्षा प्रशिक्षण की कमी और काम की गति बढ़ाने के लिए स्टील-मेश दस्ताने का उपयोग न करने की उपेक्षा।",
    "Operator used chemical stain remover and left bay in a hurry without locking chemical storage drum clasp.": "रसायन का उपयोग करने के बाद ऑपरेटर जल्दीबाजी में ढक्कन बंद करना और स्टोरेज ड्रम का लॉक लगाना भूल गया।",
    "Surge of seasonal grey-goods supply overload filling normal warehouse floor racks entirely.": "मौसम के दौरान अचानक रसद ब्लॉक होने से सामान्य भंडारण अलमारियों का भर जाना।",
    "Wear-and-tear degradation or process compliance deviation under current manual controls.": "घिसाव या वर्तमान मैनुअल नियंत्रणों के तहत प्रक्रिया अनुपालन विचलन।",
    "Abrasive mechanics or manual control procedures failed of plant specifications.": "अपघर्षक यांत्रिक या मैन्युअल नियंत्रण प्रक्रियाएं संयंत्र विशिष्टताओं के विफल रहीं।",
    "Abrasive mechanical contact on power drop feed during layout change left line insulation severed.": "लेआउट परिवर्तन के दौरान बिजली के तारों पर रगड़ होने से सुरक्षा परत कट गई।",

    // Corrective Actions
    "Immediately move and stack the material boxes behind the designated yellow lines to secure walkway clearance.": "मार्ग अवरोध दूर करने और आवागमन सुरक्षित करने के लिए सामग्री के बक्सों को तुरंत चिह्नित पीली रेखाओं के पीछे व्यवस्थित करें।",
    "Immediately relocate all cartons and pallets back within the yellow storage markers.": "तुरंत सभी डिब्बों और पैलेटों को वापस पीली सीमा चिह्नों के भीतर स्थानांतरित करें।",
    "Deploy dry-absorption granules, clean area with industrial degreaser, and cordon off area.": "फर्श पर रासायनिक शोषक पाउडर फैलाएं, औद्योगिक क्लीनर से अच्छी तरह साफ करें, और उस क्षेत्र की घेराबंदी करें।",
    "Immediately clear all dumpsters, bins, and physical materials from the emergency exit pathway.": "आपातकालीन निकास मार्ग से तुरंत सभी कचरा बक्से, डिब्बे और भौतिक सामग्री को हटाकर मार्ग खोलें।",
    "Tag-out the cutting platform, place warning note, and remount the safety composite shield cover.": "कटिंग प्लेटफॉर्म को सुरक्षात्मक लाल टैग के साथ बंद (Tag-out) करें, और कवर को तुरंत ठीक से लगाएं।",
    "Check circuit breakers, swap active controller mainboard unit with clean spares.": "विद्युत सर्किट ब्रेकर्स की जांच करें, दोषपूर्ण नियंत्रित बोर्ड को चालू स्पेयर बोर्ड से बदलें।",
    "Depressurize the local line valve, unscrew leaking coupler, and screw in a fresh brass quick-fitting.": "स्थानीय वायु आपूर्ति वाल्व को बंद कर दबाव कम करें, रिसाव कपलर को हटाकर नया पीतल कपलर फिट करें।",
    "Lockout-Tagout (LOTO) steam board instantly, cut power, and install professional heavy-jacket replacement cord.": "तुरंत स्टीम बोर्ड को लॉकआउट-टैगआउट (LOTO) करें, और पेशेवर केबल से वायरिंग दुरुस्त करें।",
    "Halt cutting block, supply premium-grade titanium-steel protective mesh gloves immediately.": "कटिंग लाइन का काम तुरंत रोकें और ऑपरेटर को सुरक्षात्मक स्टील-मेश ग्लव्स प्रदान करें।",
    "Put on safety respirator, seal chemical drum with proper locking ring, and activate exhaust extraction fans.": "सुरक्षात्मक फेस मास्क पहनें, रिसाव ड्रम को वाइपर से सील करें और तत्काल वेंटिलेशन निकास पंखे चालू करें।",
    "Cordon off sector, use forklift to carefully downstack excess cartons and split stack weight safely.": "क्षेत्र की घेराबंदी करें, अतिरिक्त और झुके हुए डिब्बों को सुरक्षित रूप से नीचे उतारने के लिए फोर्कलिफ्ट का उपयोग करें।",
    "Instruct local supervisor to perform floor check and secure the localized workspace immediately.": "स्थानीय पर्यवेक्षक को तुरंत फर्श की जांच करने और स्थानीय कार्यक्षेत्र को सुरक्षित करने का निर्देश दें।",
    "Halt line operations and verify safety guidelines with local operators.": "लाइन संचालन रोकें और स्थानीय ऑपरेटरों के साथ सुरक्षा दिशानिर्देशों को सत्यापित करें।",
    "Secure breaker block, cordon zone with hazardous warning tape, and run electrical team replacement.": "सुरक्षा ब्रेकर को बंद करें, खतरे की चेतावनी वाली टेप से क्षेत्र की घेराबंदी करें, और मरम्मत कार्य चालू करें।",

    // Preventive Actions
    "Re-train sewing staff on yellow boundary markings and implement daily supervisor aisle audits.": "सिलाई स्टाफ को पीली सीमा चिह्नों पर फिर से प्रशिक्षित करें और दैनिक पर्यवेक्षक गलियारा ऑडिट लागू करें।",
    "Implement floor-manager daily zoning sweeps and floor painting refresh every 6 months.": "फर्श प्रबंधक द्वारा दैनिक स्वीप ऑडिट लागू करें और हर 6 महीने में फर्श की रेखाओं को फिर से पेंट करें।",
    "Fit catch-pans underneath high-speed sewing machines and include oil seals in PM checks.": "मशीनों के नीचे धातु के तेल-संग्रह पैड लगाएं और साप्ताहिक सुरक्षा रखरखाव सूची में इसकी जांच शामिल करें।",
    "Install mechanical fire alarm floor bars on exit pathways and implement shift-wise physical block audits.": "निकास मार्गों पर यांत्रिक फायर अलार्म बार स्थापित करें और पारियों के दौरान फिजिकल कॉरिडोर ऑडिट आयोजित करें।",
    "Install safety magnetic interlock switches that inhibit machine motor start if shield is open.": "सुरक्षा चुंबकीय इंटरलॉक स्विच स्थापित करें जो शील्ड खुला होने पर मशीन मोटर शुरू करने से रोकें।",
    "Install central electronic line stabilizer and fit surge protector units to high-tech digital machinery.": "उच्च तकनीक वाले डिजिटल उपकरणों में वोल्टेज स्टेबलाइजर और ओवर-वोल्टेज सुरक्षा इकाइयां स्थापित करें।",
    "Introduce soapy bubble leak audits every weekend shift and standardize heavy-duty steel couplings.": "सप्ताहांत की शिफ्ट के दौरान लीक ऑडिट शुरू करें और भारी ड्यूटी वाले स्टेनलेस स्टील कपलर का उपयोग करें।",
    "Install overhead spring-tension wire counterweights to suspend heavy electrical cords above workspace plates.": "दबाव प्लेटों के ऊपर केबलों को हवा में लटकाने के लिए स्प्रिंग-तनावयुक्त सपोर्ट हैंगर स्थापित करें।",
    "Establish daily tool-box talks and mandatory peer PPE check-ins before blade ignition.": "कार्यस्थल की दैनिक वार्ता (Toolbox talk) और ब्लेड शुरू करने से पहले अनिवार्य पीपीई चेक-इन नियम स्थापित करें।",
    "Fit containers with self-sealing vacuum caps and establish secondary containment spills berms.": "डिब्बों पर स्व-बंद होने वाले ढक्कन लगाएं और रसायनों की सुरक्षा के लिए दैनिक पर्यवेक्षक ऑडिट जांच सूची बनाएं।",
    "Enforce a rigid rule of max 2.5 meters stack heights without rack barriers and purchase heavy duty racking frames.": "भंडारण रैक के बिना अधिकतम 2.5 मीटर ढेर ऊँचाई नियम को सख्ती से लागू करें और भारी रैक स्थापित करें।",
    "Deploy standard checklist reviews and reinforce operator visual accountability training.": "मानक चेकलिस्ट समीक्षाएं तैनात करें और ऑपरेटरों को सुरक्षा उत्तरदायित्व हेतु प्रशिक्षित करें।",
    "Implement standard checks and audits once per 12 hour cycle.": "प्रत्येक 12 घंटे के चक्र में एक बार मानक जांच और सुरक्षा ऑडिट लागू करें।",
    "Incorporate armored conduit runs for all low-bench machines and install automatic residual current breakers (RCBO).": "सभी कम ऊंचाई वाली मशीनों के लिए बख्तरबंद वायरिंग लगाएं और अर्थ लीकेज सर्किट ब्रेकर स्थापित करें।"
  },
  ta: {
    // Tamil fallbacks if helpful for robustness
  },
  kn: {
    // Kannada fallbacks if helpful for robustness
  }
};

/**
 * Translates an audit text dynamically based on the target language.
 * Falls back to the original English text if translation is not found.
 */
export function translateAuditText(text: string, lang: string, fallbackHi?: string): string {
  if (!text || lang === 'en') return text;
  
  if (lang === 'hi' && fallbackHi) {
    return fallbackHi;
  }
  
  const cleanKey = text.trim();
  const dict = auditTranslations[lang];
  
  if (dict && dict[cleanKey]) {
    return dict[cleanKey];
  }
  
  // Also try case-insensitive and substring fallback
  if (dict) {
    const keys = Object.keys(dict);
    const matchedKey = keys.find(k => k.toLowerCase() === cleanKey.toLowerCase());
    if (matchedKey) {
      return dict[matchedKey];
    }
  }

  return text;
}

// Quick Hazard Selection translations for en, ta, kn, hi
const quickHazardTranslations: Record<string, Record<string, string>> = {
  hi: {
    "Quick Hazard Selection": "त्वरित सुरक्षा-खतरा चयन",
    "Select one of the predefined industrial compliance hazards below to auto-populate the smart AI Audit form instantly.": "स्मार्ट एआई ऑडिट फॉर्म को तुरंत भरने के लिए नीचे दिए गए पूर्व-निर्धारित औद्योगिक अनुपालन खतरों में से एक का चयन करें।",
    "Safety Hazards": "सुरक्षा खतरे",
    "Critical": "गंभीर",
    "High": "उच्च",
    "Medium": "मध्यम",
    "Moderate": "मध्यम",
    "Low": "निम्न",
    "Admin Mode": "एडमिन मोड",
    "Manage Templates": "टेंपलेट प्रबंधित करें",
    "Use Template": "टेंपलेट का उपयोग करें",
    "Select": "चुनें",
    "Selected": "चयनित",
    "Report": "रिपोर्ट करें",
    "Uploading...": "अपलोड किया जा रहा है...",

    // Cards
    "Material Outside Yellow Line": "पीली रेखा के बाहर सामग्री",
    "Material stored outside the yellow safety boundary lines in the warehouse corridor.": "गोदाम के गलियारे में पीली सुरक्षा सीमा रेखाओं के बाहर सामग्री संग्रहित की गई है।",
    "Oil Leakage Near Machine": "मशीन के पास तेल का रिसाव",
    "Active lubrication fluid or oil leakage under the machine station, posing slippage risk.": "मशीन स्टेशन के नीचे सक्रिय स्नेहन द्रव या तेल का रिसाव, जिससे फिसलने का खतरा है।",
    "Needle on Sewing Floor": "सिलाई फ्लोर पर सुई",
    "Broken or intact sewing needle left lying in pedestrian passage on sewing floor.": "सिलाई फ्लोर पर पैदल चलने वाले मार्ग पर टूटी या साबुत सिलाई सुई पड़ी हुई है।",
    "Fire Extinguisher Blocked": "अग्निशामक यंत्र अवरुद्ध",
    "Storage cart, carton boxes, or textile materials blocking access to emergency fire extinguisher.": "स्टोरेज कार्ट, कार्टन बॉक्स या कपड़ा सामग्री आपातकालीन अग्निशामक यंत्र तक पहुँच को अवरुद्ध कर रही है।",
    "Missing Machine Guard": "मशीन सुरक्षा गार्ड गायब",
    "Flywheel belt guard or needle safety shield missing from machinery during operation.": "संचालन के दौरान मशीनरी से फ्लाईव्हील बेल्ट गार्ड या सुई सुरक्षा कवच गायब है।",
    "Electrical Cable Across Walkway": "मार्ग पर फैला बिजली का केबल",
    "Extension or power supply cord lying exposed across a standard walking walkway.": "एक मानक चलने वाले मार्ग पर एक्सटेंशन या बिजली की आपूर्ति का तार खुला पड़ा हुआ है।",
    "Emergency Exit Blocked": "आपातकालीन निकास मार्ग अवरुद्ध",
    "Bins, boxes, or fabric rolls stacked inside the primary emergency fire exit path.": "प्राथमिक आपातकालीन निकास मार्ग के भीतर डिब्बे, बक्से या कपड़े के रोल रखे गए हैं।",
    "Improper PPE Usage": "अनुचित पीपीई उपयोग",
    "Operator executing active operational work without required earplugs, safety footwear, or gloves.": "ऑपरेटर आवश्यक कान के प्लग, सुरक्षा जूते या दस्ताने के बिना सक्रिय परिचालन कार्य कर रहा है।",
    "Fabric Rolls Improperly Stacked": "कपड़े के रोल अनुचित तरीके से रखे गए हैं",
    "Heavy fabric or raw material rolls stacked unevenly and dangerously high on pallets.": "भारी कपड़े या कच्चे माल के रोल पैलेट पर असमान रूप से और खतरनाक रूप से ऊंचे रखे गए हैं।",
    "Chemical Spill": "रासायनिक रिसाव",
    "Active liquid chemical, spot-remover solvent, or machine solvent spilled onto concrete slab floor.": "कंक्रीट स्लैब फर्श पर सक्रिय तरल रसायन, दाग-हटाने वाला विलायक या मशीन विलायक फैल गया है।"
  },
  ta: {
    "Quick Hazard Selection": "விரைவான ஆபத்து தேர்வு",
    "Select one of the predefined industrial compliance hazards below to auto-populate the smart AI Audit form instantly.": "ஸ்மார்ட் AI தணிக்கை படிவத்தை உடனடியாக நிரப்ப கீழே உள்ள முன்பே வரையறுக்கப்பட்ட தொழில்துறை இணக்க ஆபத்துகளில் ஒன்றைத் தேர்ந்தெடுக்கவும்.",
    "Safety Hazards": "பாதுகாப்பு ஆபத்துகள்",
    "Critical": "மிக முக்கியமானது",
    "High": "அதிகம்",
    "Medium": "நடுத்தரம்",
    "Moderate": "மிதமானது",
    "Low": "குறைவு",
    "Admin Mode": "நிர்வாகி பயன்முறை",
    "Manage Templates": "வார்ப்புருக்களை நிர்வகி",
    "Use Template": "வடிவமைப்பைப் பயன்படுத்தவும்",
    "Select": "தேர்ந்தெடு",
    "Selected": "தேர்ந்தெடுக்கப்பட்டது",
    "Report": "அறிவிக்கவும்",
    "Uploading...": "பதிவேற்றப்படுகிறது...",

    // Cards
    "Material Outside Yellow Line": "மஞ்சள் பாதுகாப்பு கோட்டிற்கு வெளியே பொருட்கள்",
    "Material stored outside the yellow safety boundary lines in the warehouse corridor.": "கிடங்கு நடைபாதையில் மஞ்சள் பாதுகாப்பு எல்லைக் கோடுகளுக்கு வெளியே பொருட்கள் சேமிக்கப்பட்டுள்ளன.",
    "Oil Leakage Near Machine": "இயந்திரத்தின் அருகே எண்ணெய் கசிவு",
    "Active lubrication fluid or oil leakage under the machine station, posing slippage risk.": "இயந்திர நிலையத்தின் கீழ் செயலில் உள்ள லூப்ரிகேஷன் திரவம் அல்லது எண்ணெய் கசிவு, வழுக்கும் அபாயத்தை ஏற்படுத்துகிறது.",
    "Needle on Sewing Floor": "தையல் தரையில் ஊசி",
    "Broken or intact sewing needle left lying in pedestrian passage on sewing floor.": "தையல் தரையில் நடந்து செல்லும் பாதையில் உடைந்த அல்லது முழுமையான தையல் ஊசி கிடக்கிறது.",
    "Fire Extinguisher Blocked": "தீயணைப்பான் அடைக்கப்பட்டுள்ளது",
    "Storage cart, carton boxes, or textile materials blocking access to emergency fire extinguisher.": "சேமிப்பு வண்டி, அட்டைப் பெட்டிகள் அல்லது ஜவுளிப் பொருட்கள் அவசர தீயணைப்பானுக்கான அணுகலைத் தடுக்கின்றன.",
    "Missing Machine Guard": "இயந்திர பாதுகாப்பு கவசம் இல்லை",
    "Flywheel belt guard or needle safety shield missing from machinery during operation.": "இயக்கத்தின் போது இயந்திரங்களில் பிளைவீல் பெல்ட் காவலர் அல்லது ஊசி பாதுகாப்பு கவசம் இல்லை.",
    "Electrical Cable Across Walkway": "நடைபாதையில் மின்சார கேபிள்",
    "Extension or power supply cord lying exposed across a standard walking walkway.": "வழக்கமான நடைபாதையின் குறுக்கே நீட்டிப்பு அல்லது மின்சாரம் வழங்கும் கேபிள் திறந்து கிடக்கிறது.",
    "Emergency Exit Blocked": "அவசரக்கால வெளியேறும் வழி அடைக்கப்பட்டுள்ளது",
    "Bins, boxes, or fabric rolls stacked inside the primary emergency fire exit path.": "அவசரகால தீ விபத்து வெளியேறும் பாதையில் குப்பைத் தொட்டிகள், பெட்டிகள் அல்லது துணி உருளைகள் அடுக்கி வைக்கப்பட்டுள்ளன.",
    "Improper PPE Usage": "முறையற்ற பிபிஇ பயன்பாடு",
    "Operator executing active operational work without required earplugs, safety footwear, or gloves.": "தேவையான காது செருகிகள், பாதுகாப்பு காலணிகள் அல்லது கையுறைகள் இல்லாமல் ஆபரேட்டர் செயலில் உள்ள செயல்பாட்டு வேலையைச் செய்கிறார்.",
    "Fabric Rolls Improperly Stacked": "துணி உருளைகள் முறையற்ற முறையில் அடுக்கி வைக்கப்பட்டுள்ளன",
    "Heavy fabric or raw material rolls stacked unevenly and dangerously high on pallets.": "தட்டுகள் மீது கனமான துணி அல்லது மூலப்பொருள் உருளைகள் சீரற்றதாகவும் ஆபத்தான உயரத்திலும் அடுக்கி வைக்கப்பட்டுள்ளன.",
    "Chemical Spill": "ரசாயன கசிவு",
    "Active liquid chemical, spot-remover solvent, or machine solvent spilled onto concrete slab floor.": "செயலில் உள்ள திரவ இரசாயனம், கறை நீக்கும் கரைப்பான் அல்லது இயந்திர கரைப்பான் கான்கிரீட் தரை மீது சிந்தப்பட்டுள்ளது."
  },
  kn: {
    "Quick Hazard Selection": "ತ್ವರಿತ ಅಪಾಯದ ಆಯ್ಕೆ",
    "Select one of the predefined industrial compliance hazards below to auto-populate the smart AI Audit form instantly.": "ಸ್ಮಾರ್ಟ್ AI ಆಡಿಟ್ ಫಾರ್ಮ್ ಅನ್ನು ತಕ್ಷಣವೇ ತುಂಬಲು ಕೆಳಗಿನ ಪೂರ್ವ-ನಿರ್ಧರಿತ ಕೈಗಾರಿಕಾ ಅಪಾಯಗಳಲ್ಲಿ ಒಂದನ್ನು ಆಯ್ಕೆಮಾಡಿ.",
    "Safety Hazards": "ಸುರಕ್ಷತಾ ಅಪಾಯಗಳು",
    "Critical": "ನಿರ್ಣಾಯಕ",
    "High": "ಹೆಚ್ಚು",
    "Medium": "ಮಧ್ಯಮ",
    "Moderate": "ಸಾಧಾರಣ",
    "Low": "ಕಡಿಮೆ",
    "Admin Mode": "ನಿರ್ವಾಹಕ ಮೋಡ್",
    "Manage Templates": "ಟೆಂಪ್ಲೇಟ್‌ಗಳನ್ನು ನಿರ್ವಹಿಸಿ",
    "Use Template": "ಟೆಂಪ್ಲೇಟ್ ಬಳಸಿ",
    "Select": "ಆಯ್ಕೆ ಮಾಡಿ",
    "Selected": "ಆಯ್ಕೆ ಮಾಡಲಾಗಿದೆ",
    "Report": "ವರದಿ ಮಾಡಿ",
    "Uploading...": "ಅಪ್‌ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ...",

    // Cards
    "Material Outside Yellow Line": "ಹಳದಿ ಸುರಕ್ಷತಾ ರೇಖೆಯ ಹೊರಗೆ ವಸ್ತುಗಳು",
    "Material stored outside the yellow safety boundary lines in the warehouse corridor.": "ಗೋದಾಮಿನ ಕಾರಿಡಾರ್‌ನಲ್ಲಿ ಹಳದಿ ಸುರಕ್ಷತಾ ಗಡಿ ರೇಖೆಗಳ ಹೊರಗೆ ವಸ್ತುಗಳನ್ನು ಸಂಗ್ರಹಿಸಲಾಗಿದೆ.",
    "Oil Leakage Near Machine": "ಯಂತ್ರದ ಬಳಿ ತೈಲ ಸೋರಿಕೆ",
    "Active lubrication fluid or oil leakage under the machine station, posing slippage risk.": "ಯಂತ್ರ ನಿಲ್ದಾಣದ ಅಡಿಯಲ್ಲಿ ಸಕ್ರಿಯ ನಯಗೊಳಿಸುವ ದ್ರವ ಅಥವಾ ತೈಲ ಸೋರಿಕೆ, ಜಾರುವ ಅಪಾಯವನ್ನು ಉಂಟುಮಾಡುತ್ತದೆ.",
    "Needle on Sewing Floor": "ಹೊಲಿಗೆ ನೆಲದ ಮೇಲೆ ಸೂಜಿ",
    "Broken or intact sewing needle left lying in pedestrian passage on sewing floor.": "ಹೊಲಿಗೆ ನೆಲದ ಮೇಲೆ ಪಾದಚಾರಿ ಮಾರ್ಗದಲ್ಲಿ ಮುರಿದ ಅಥವಾ ಹಾಗೇ ಇರುವ ಹೊಲಿಗೆ ಸೂಜಿ ಬಿದ್ದಿದೆ.",
    "Fire Extinguisher Blocked": "ಅಗ್ನಿಶಾಮಕ ಸಾಧನ ನಿರ್ಬಂಧಿಸಲಾಗಿದೆ",
    "Storage cart, carton boxes, or textile materials blocking access to emergency fire extinguisher.": "ಶೇಖರಣಾ ಕಾರ್ಟ್, ಕಾರ್ಟನ್ ಪೆಟ್ಟಿಗೆಗಳು ಅಥವಾ ಜವಳಿ ವಸ್ತುಗಳು ತುರ್ತು ಅಗ್ನಿಶಾಮಕ ಸಾಧನಕ್ಕೆ ಪ್ರವೇಶವನ್ನು ತಡೆಯುತ್ತಿವೆ.",
    "Missing Machine Guard": "ಯಂತ್ರದ ರಕ್ಷಾಕವಚ ನಾಪತ್ತೆ",
    "Flywheel belt guard or needle safety shield missing from machinery during operation.": "ಕಾರ್ಯಾಚರಣೆಯ ಸಮಯದಲ್ಲಿ ಯಂತ್ರೋಪಕರಣಗಳಿಂದ ಫ್ಲೈವೀಲ್ ಬೆಲ್ಟ್ ಗಾರ್ಡ್ ಅಥವಾ ಸೂಜಿ ಸುರಕ್ಷತಾ ಕವಚವು ನಾಪತ್ತೆಯಾಗಿದೆ.",
    "Electrical Cable Across Walkway": "ನಡೆದ ಹಾದಿಯಲ್ಲಿ ವಿದ್ಯುತ್ ಕೇಬಲ್",
    "Extension or power supply cord lying exposed across a standard walking walkway.": "ಸಾಮಾನ್ಯ ಪಾದಚಾರಿ ಮಾರ್ಗದಾದ್ಯಂತ ವಿಸ್ತರಣೆ ಅಥವಾ ವಿದ್ಯುತ್ ಸರಬರಾಜು ತಂತಿ ತೆರೆದುಕೊಂಡಿದೆ.",
    "Emergency Exit Blocked": "ತುರ್ತು ನಿರ್ಗಮನ ದ್ವಾರ ನಿರ್ಬಂಧಿಸಲಾಗಿದೆ",
    "Bins, boxes, or fabric rolls stacked inside the primary emergency fire exit path.": "ಪ್ರಾಥಮಿಕ ತುರ್ತು ಅಗ್ನಿ ನಿರ್ಗಮನ ಹಾದಿಯಲ್ಲಿ ಬಿನ್‌ಗಳು, ಪೆಟ್ಟಿಗೆಗಳು ಅಥವಾ ಬಟ್ಟೆಯ ರೋಲ್‌ಗಳನ್ನು ಜೋಡಿಸಿಡಲಾಗಿದೆ.",
    "Improper PPE Usage": "ಅಸಮರ್ಪಕ ಪಿಪಿಇ ಬಳಕೆ",
    "Operator executing active operational work without required earplugs, safety footwear, or gloves.": "ಅಗತ್ಯವಿರುವ ಕಿವಿ ಪ್ಲಗ್‌ಗಳು, ಸುರಕ್ಷತಾ ಶೂಗಳು ಅಥವಾ ಕೈಗವಸುಗಳಿಲ್ಲದೆ ಆಪರೇಟರ್ ಸಕ್ರಿಯ ಕಾರ್ಯಾಚರಣೆಯ ಕೆಲಸವನ್ನು ನಿರ್ವಹಿಸುತ್ತಿದ್ದಾರೆ.",
    "Fabric Rolls Improperly Stacked": "ಬಟ್ಟೆಯ ರೋಲ್‌ಗಳನ್ನು ಅಸಮರ್ಪಕವಾಗಿ ಜೋಡಿಸಲಾಗಿದೆ",
    "Heavy fabric or raw material rolls stacked unevenly and dangerously high on pallets.": "ಭಾರೀ ಬಟ್ಟೆ ಅಥವಾ ಕಚ್ಚಾ ವಸ್ತುಗಳ ರೋಲ್‌ಗಳನ್ನು ಪ್ಯಾಲೆಟ್‌ಗಳ ಮೇಲೆ ಅಸಮವಾಗಿ ಮತ್ತು ಅಪಾಯಕಾರಿಯಾಗಿ ಎತ್ತರಕ್ಕೆ ಜೋಡಿಸಲಾಗಿದೆ.",
    "Chemical Spill": "ರಾಸಾಯನಿಕ ಸೋರಿಕೆ",
    "Active liquid chemical, spot-remover solvent, or machine solvent spilled onto concrete slab floor.": "ಸಕ್ರಿಯ ದ್ರವ ರಾಸಾಯನಿಕ, ಕಲೆ ನಿವಾರಕ ದ್ರಾವಕ ಅಥವಾ ಯಂತ್ರ ದ್ರಾವಕ ಕಾಂಕ್ರೀಟ್ ನೆಲದ ಮೇಲೆ ಚೆಲ್ಲಿದೆ."
  }
};

/**
 * Translates text for the Quick Hazard Selection section.
 */
export function translateQuickHazardText(text: string, lang: string): string {
  if (!text || lang === 'en') return text;
  
  const cleanKey = text.trim();
  const dict = quickHazardTranslations[lang];
  
  if (dict && dict[cleanKey]) {
    return dict[cleanKey];
  }
  
  if (dict) {
    const keys = Object.keys(dict);
    const matchedKey = keys.find(k => k.toLowerCase() === cleanKey.toLowerCase());
    if (matchedKey) {
      return dict[matchedKey];
    }
  }
  
  return text;
}

