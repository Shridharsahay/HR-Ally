// ================= WOMEN QUESTIONS =================

const womenQuestions = [

{
question:"Which condition is commonly linked to severe menstrual pain?",
options:["PCOS","Endometriosis","Anemia","Thyroid"],
correct:"Endometriosis",
fact:"Endometriosis affects around 10% of women globally.",
explanation:"Endometriosis occurs when tissue similar to uterus lining grows outside uterus causing severe pain.",
article:"https://www.who.int/news-room/fact-sheets/detail/endometriosis"
},

{
question:"What is considered a normal menstrual cycle length?",
options:["7 days","14 days","21–35 days","60 days"],
correct:"21–35 days",
fact:"28 days is average but 21–35 days is normal.",
explanation:"Menstrual cycles vary between individuals.",
article:"https://www.nhs.uk/conditions/periods/"
},

{
question:"What percentage of women are affected by PCOS globally?",
options:["1–2%","5–8%","10–13%","20–30%"],
correct:"10–13%",
fact:"Up to 70% of women with PCOS remain undiagnosed.",
explanation:"PCOS causes hormonal imbalance and irregular periods.",
article:"https://www.who.int/news-room/fact-sheets/detail/polycystic-ovary-syndrome"
},

{
question:"Why do many women experience fatigue during periods?",
options:["Hormones","Iron deficiency","Dehydration","All of the above"],
correct:"All of the above",
fact:"Heavy periods can lead to iron deficiency.",
explanation:"Blood loss and hormonal changes cause fatigue.",
article:"https://www.medicalnewstoday.com/articles/anemia-and-periods"
},

{
question:"Which factors affect menstrual cycle?",
options:["Stress","Sleep","Diet","All of the above"],
correct:"All of the above",
fact:"Lifestyle affects hormonal balance.",
explanation:"Stress and lifestyle influence menstrual cycle.",
article:"https://my.clevelandclinic.org/health/articles/10132-menstrual-cycle"
},

{
question:"What contributes to menstrual stigma?",
options:["Cultural silence","Lack of awareness","Social stigma","All of the above"],
correct:"All of the above",
fact:"1.8 billion people menstruate globally.",
explanation:"Awareness reduces stigma.",
article:"https://www.unicef.org/wash/menstrual-hygiene"
},

{
question:"Heavy menstrual bleeding may lead to:",
options:["Fatigue","Iron deficiency","Anemia","All of the above"],
correct:"All of the above",
fact:"Heavy periods linked to anemia.",
explanation:"Blood loss reduces iron levels.",
article:"https://www.medicalnewstoday.com/articles/anemia-and-periods"
},

{
question:"Why is menstrual awareness important?",
options:["Health","Empathy","Reduce stigma","All of the above"],
correct:"All of the above",
fact:"Awareness improves wellbeing.",
explanation:"Education promotes supportive environments.",
article:"https://www.unicef.org/documents/guidance-menstrual-health-and-hygiene"
},

{
question:"Which symptom may indicate hormonal imbalance?",
options:["Acne","Irregular periods","Hair thinning","All of the above"],
correct:"All of the above",
fact:"Hormones affect multiple body systems.",
explanation:"Hormonal imbalance causes multiple symptoms.",
article:"https://www.healthline.com/health/hormonal-imbalance"
},

{
question:"When should severe period pain be evaluated?",
options:["Always ignore","Only sometimes","If severe or persistent","Never"],
correct:"If severe or persistent",
fact:"Severe pain may indicate medical condition.",
explanation:"Consult doctor for severe symptoms.",
article:"https://www.nhs.uk/conditions/period-pain/"
}

];


// ================= MEN QUESTIONS =================

const menQuestions = [

{
question:"What is average menstrual cycle length?",
options:["7 days","14 days","21–35 days","60 days"],
correct:"21–35 days",
fact:"28 days is average not fixed.",
explanation:"Cycle varies among individuals.",
article:"https://www.nhs.uk/conditions/periods/"
},

{
question:"Which symptom is commonly experienced during periods?",
options:["Fatigue","Pain","Mood swings","All of the above"],
correct:"All of the above",
fact:"Symptoms vary widely.",
explanation:"Hormonal changes cause symptoms.",
article:"https://www.healthline.com/health/womens-health/pms-symptoms"
},

{
question:"Why should men be aware of menstrual health?",
options:["Empathy","Support","Reduce stigma","All of the above"],
correct:"All of the above",
fact:"Awareness improves workplace culture.",
explanation:"Support improves environment.",
article:"https://www.unicef.org/wash/menstrual-hygiene"
},

{
question:"Which factor affects menstrual cycle?",
options:["Stress","Sleep","Diet","All of the above"],
correct:"All of the above",
fact:"Lifestyle affects hormones.",
explanation:"Health factors impact cycles.",
article:"https://my.clevelandclinic.org/health/articles/10132-menstrual-cycle"
},

{
question:"Which condition affects menstrual health?",
options:["PCOS","Endometriosis","Stress","All of the above"],
correct:"All of the above",
fact:"Multiple factors impact health.",
explanation:"Awareness helps support.",
article:"https://www.who.int"
},

{
question:"Why menstrual awareness important?",
options:["Support","Inclusion","Empathy","All of the above"],
correct:"All of the above",
fact:"Awareness improves culture.",
explanation:"Education builds empathy.",
article:"https://www.unicef.org"
},

{
question:"What reduces menstrual stigma?",
options:["Education","Discussion","Awareness","All of the above"],
correct:"All of the above",
fact:"Education reduces stigma.",
explanation:"Open discussion promotes acceptance.",
article:"https://www.unicef.org"
},

{
question:"Which hormone plays role in menstruation?",
options:["Estrogen","Testosterone","Adrenaline","None"],
correct:"Estrogen",
fact:"Hormones regulate cycle.",
explanation:"Estrogen controls reproductive cycle.",
article:"https://www.nhs.uk"
},

{
question:"Why menstrual leave discussed?",
options:["Health","Wellbeing","Productivity","All of the above"],
correct:"All of the above",
fact:"Support improves performance.",
explanation:"Health policies benefit employees.",
article:"https://www.unicef.org"
},

{
question:"Awareness helps in:",
options:["Support","Empathy","Inclusion","All of the above"],
correct:"All of the above",
fact:"Awareness builds better workplaces.",
explanation:"Education promotes inclusivity.",
article:"https://www.unicef.org"
}

];


// ================= LOGIC =================

let quizType = localStorage.getItem("quizType");
let questions = quizType === "women" ? womenQuestions : menQuestions;

let current = 0;
let score = 0;


function loadQuestion(){

document.getElementById("result").innerHTML="";

let q = questions[current];

document.getElementById("question").innerText = q.question;

let optionsHTML="";

q.options.forEach(option =>{
optionsHTML += `<button onclick="checkAnswer('${option}')">${option}</button>`;
});

document.getElementById("options").innerHTML = optionsHTML;

}


function checkAnswer(answer){

let q = questions[current];

let result = "";

if(answer === q.correct){
score++;
result="Correct";
}else{
result="Wrong";
}

document.getElementById("result").innerHTML = `
<h3>${result}</h3>
<p><strong>Explanation:</strong> ${q.explanation}</p>
<p><strong>Fact:</strong> ${q.fact}</p>
<a href="${q.article}" target="_blank">Read Article</a>
`;

document.getElementById("nextBtn").style.display="block";

}


function nextQuestion(){

current++;

if(current >= questions.length){

localStorage.setItem("score",score);
localStorage.setItem("total",questions.length);

window.location.href="result.html";

return;
}

loadQuestion();
document.getElementById("nextBtn").style.display="none";

}

loadQuestion();