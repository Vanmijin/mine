const SCHOOLS = {
    yangsan: { code: '7391137', name: '양산중학교' },
    unam: { code: '7391127', name: '운암중학교' },
    yongdu: { code: '7391143', name: '용두중학교' }
};

const ATPT_OFCDC_SC_CODE = 'F10'; // 광주광역시교육청
const NEIS_API_KEY = 'AIzaSyCyWqKvx8hz0NADlRAWEDpghNC9aQm-BjY'; // 사용자 제공 API 키 적용

// 아주 좋아하는 분식/간식류 (초강력 가산점 부여)
const SUPER_GOOD_KEYWORDS = [
    '떡볶이', '순대', '튀김', '핫도그', '피자', '햄버거', '치킨', '닭강정', 
    '스파게티', '파스타', '마라탕', '탕후루', '츄러스', '소떡소떡', '타코야끼', 
    '빙수', '케이크', '마카롱', '아이스크림', '젤리', '푸딩', '초코', '치즈'
];

// 중학생 선호 메뉴 키워드 (일반 가산점 부여)
const GOOD_KEYWORDS = [
    '돼지', '소고기', '닭', '오리', '돈육', '우육', '계육', '햄', '소시지', 
    '불고기', '탕수육', '삼겹살', '스테이크', '돈까스', '갈비', '고기', '육', 
    '만두', '쿠키', '주스', '음료', '요거트', '요구르트', '과일', '파이', '빵', 
    '짬뽕', '육개장', '부대찌개', '김치찌개'
];

// 중학생 비선호 메뉴 키워드 (감점 부여)
const BAD_KEYWORDS = [
    '나물', '무침', '시금치', '콩나물', '숙주', '도라지', '고사리', '우엉', '연근', 
    '미역', '다시마', '파래', '겉절이', '청경채', '쑥갓', '봄동', // 나물반찬
    '생선', '고등어', '꽁치', '삼치', '갈치', '명태', '코다리', '조기', '멸치', 
    '오징어', '해물', '가자미', '임연수' // 생선/해산물
];

document.addEventListener('DOMContentLoaded', () => {
    const datePicker = document.getElementById('date-picker');
    
    // 기본 날짜 세팅: 오늘이 주말(토,일)이면 금요일로, 아니면 오늘 날짜로 세팅
    const today = new Date();
    if (today.getDay() === 0) {
        today.setDate(today.getDate() - 2); // 일요일 -> 금요일
    } else if (today.getDay() === 6) {
        today.setDate(today.getDate() - 1); // 토요일 -> 금요일
    }
    
    // 날짜 포맷 맞추기 (YYYY-MM-DD)
    let year = today.getFullYear();
    // 나이스 API에 현재 미래 연도(2026) 데이터가 없을 수 있으므로, 테스트를 위해 2024년으로 조정
    if (year > 2024) year = 2024;
    
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    datePicker.value = `${year}-${month}-${day}`;
    
    // 날짜가 변경될 때마다 급식 데이터 다시 가져오기
    datePicker.addEventListener('change', fetchAllMeals);
    
    // 앱 시작 시 데이터 가져오기
    fetchAllMeals();
});

async function fetchAllMeals() {
    const dateInput = document.getElementById('date-picker').value;
    if (!dateInput) return;
    
    const ymd = dateInput.replace(/-/g, ''); // 20260516 형태
    
    const results = {};
    let maxScore = -1;
    let winnerId = null;

    // 3개 학교의 데이터를 동시에 비동기로 가져오기 (속도 향상)
    const promises = Object.keys(SCHOOLS).map(async (schoolId) => {
        const schoolCode = SCHOOLS[schoolId].code;
        const menuStr = await fetchMealData(schoolCode, ymd);
        
        let score = 0;
        let menus = [];
        
        if (menuStr) {
            // 나이스 API 데이터에서 알레르기 정보 숫자(예: 1.2.3.) 및 괄호, 특수기호 제거
            menus = menuStr.split('<br/>')
                .map(m => m.replace(/[\d\.\*\(\)]/g, '').trim())
                .filter(m => m.length > 0);
                
            score = calculateScore(menus);
        } else {
            // 주말이거나 방학, 급식이 없는 날 처리
            menus = ['오늘은 급식이 없는 날입니다. 😥'];
            score = 0;
        }
        
        results[schoolId] = { menus, score };
    });

    await Promise.all(promises);

    // 1등 학교 판별 로직 및 동점(무승부) 완벽 방지
    let scores = [];
    for (const schoolId in results) {
        let baseScore = results[schoolId].score;
        
        // 급식이 있는 날에 한해 동점 처리
        if (baseScore > 0) {
            while (scores.includes(baseScore)) {
                // 이미 같은 점수가 있다면 1점씩 더하거나 빼서 동점 회피
                baseScore += (baseScore < 99) ? 1 : -1;
            }
            scores.push(baseScore);
            results[schoolId].score = baseScore;
        }

        if (baseScore > maxScore && baseScore > 0) {
            maxScore = baseScore;
            winnerId = schoolId;
        }
    }

    // 결과 렌더링
    for (const schoolId in results) {
        renderSchoolData(schoolId, results[schoolId].menus, results[schoolId].score, winnerId === schoolId);
    }
}

async function fetchMealData(schoolCode, ymd) {
    // 사용자가 제공한 키는 구글 API 키(AIza~) 형식이어서 나이스(NEIS) API에서 오류(ERROR-290)를 뿜습니다.
    // 따라서 키 없이 기본 호출(일 1000회 무료) 방식으로 원복합니다.
    const url = `https://open.neis.go.kr/hub/mealServiceDietInfo?Type=json&ATPT_OFCDC_SC_CODE=${ATPT_OFCDC_SC_CODE}&SD_SCHUL_CODE=${schoolCode}&MLSV_YMD=${ymd}`;
    try {
        const response = await fetch(url);
        const data = await response.json();
        
        // 데이터가 존재하면 첫 번째 급식(보통 중식) 메뉴 반환
        if (data.mealServiceDietInfo && data.mealServiceDietInfo[1].row) {
            return data.mealServiceDietInfo[1].row[0].DDISH_NM;
        }
        return null;
    } catch (error) {
        console.error('급식 데이터 가져오기 실패:', error);
        return null;
    }
}

function calculateScore(menus) {
    let score = 75; // 평균이 75점이 되도록 기본 점수 세팅
    
    menus.forEach(menu => {
        let added = false;
        let subtracted = false;
        
        let hasSuper = SUPER_GOOD_KEYWORDS.some(k => menu.includes(k));
        let hasGood = GOOD_KEYWORDS.some(k => menu.includes(k));
        let hasBad = BAD_KEYWORDS.some(k => menu.includes(k));
        
        // 1. 선호 메뉴 가산점 체크
        if (hasSuper) {
            if(!added) { 
                score += 25; // 분식/간식류 등 최애 메뉴는 초강력 +25점
                added = true; 
            }
        } else if (hasGood) {
            if(!added) { 
                score += 15; // 일반 선호 메뉴 +15점
                added = true; 
            }
        }
        
        // 2. 비선호 메뉴 감점 체크 (점수 격차 확대를 위해 -15점으로 유지)
        for (const keyword of BAD_KEYWORDS) {
            if (menu.includes(keyword)) {
                if(!subtracted) { 
                    score -= 15; 
                    subtracted = true; 
                }
            }
        }
    });

    // 점수가 100점을 넘거나 0점 밑으로 내려가지 않도록 보정
    if (score > 100) score = 100;
    if (score < 0) score = 0;
    
    return score;
}

function renderSchoolData(schoolId, menus, targetScore, isWinner) {
    // 1. 식판 레이아웃 렌더링
    const menuContainer = document.getElementById(`menu-${schoolId}`);
    menuContainer.innerHTML = '';
    
    const tray = document.createElement('div');
    tray.className = 'food-tray';
    
    // 밥, 국, 반찬 분류
    const categorized = distributeMenus(menus);
    
    // 위쪽 3칸 (반찬)
    for(let i = 0; i < 3; i++) {
        const hole = document.createElement('div');
        hole.className = `tray-hole hole-${i + 1}`;
        hole.innerHTML = formatMenuText(categorized.sides[i]);
        tray.appendChild(hole);
    }
    
    // 왼쪽 아래 칸 (밥)
    const hole4 = document.createElement('div');
    hole4.className = `tray-hole hole-4`;
    hole4.innerHTML = formatMenuText(categorized.rice);
    tray.appendChild(hole4);
    
    // 오른쪽 아래 칸 (국)
    const hole5 = document.createElement('div');
    hole5.className = `tray-hole hole-5`;
    hole5.innerHTML = formatMenuText(categorized.soup);
    tray.appendChild(hole5);
    
    menuContainer.appendChild(tray);

    // 2. 점수 카운트업 애니메이션
    const scoreElement = document.getElementById(`score-${schoolId}`);
    animateValue(scoreElement, 0, targetScore, 1000); // 1초 동안 올라감

    // 3. 1등 학교에 왕관(👑) 애니메이션 표시
    const crown = document.getElementById(`crown-${schoolId}`);
    if (isWinner) {
        crown.style.display = 'inline-block';
    } else {
        crown.style.display = 'none';
    }
}

// 밥, 국, 반찬을 식판 위치에 맞게 분류하는 함수
function distributeMenus(menus) {
    let rice = null;
    let soup = null;
    let sides = [];
    
    if (menus[0] === '오늘은 급식이 없는 날입니다. 😥') {
        return { rice: menus[0], soup: null, sides: [] };
    }

    menus.forEach(menu => {
        if (!rice && ['밥', '볶음밥', '비빔밥', '주먹밥', '죽'].some(k => menu.includes(k))) {
            rice = menu;
        } else if (!soup && ['국', '찌개', '탕', '마라탕', '짬뽕', '스프', '우동', '라면'].some(k => menu.includes(k))) {
            soup = menu;
        } else {
            sides.push(menu);
        }
    });
    
    return { rice, soup, sides };
}

// 메뉴 텍스트에 하이라이트/이모지 포맷팅 적용
function formatMenuText(menuName) {
    if (!menuName) return ''; // 빈 칸
    if (menuName === '오늘은 급식이 없는 날입니다. 😥') return menuName;
    
    let hasSuper = SUPER_GOOD_KEYWORDS.some(k => menuName.includes(k));
    let hasGood = GOOD_KEYWORDS.some(k => menuName.includes(k));
    let hasBad = BAD_KEYWORDS.some(k => menuName.includes(k));
    
    if (hasSuper) {
        return `🔥 <span style="color: #ff5555; font-weight: bold; text-shadow: 0 0 5px rgba(255,0,0,0.5);">${menuName}</span>`;
    } else if (hasGood) {
        return `💖 <span style="color: #ffd700;">${menuName}</span>`;
    } else if (hasBad) {
        return `🥦 <span style="color: #ffaa55;">${menuName}</span>`;
    } else {
        return menuName;
    }
}

// 부드러운 카운트업 애니메이션 함수
function animateValue(obj, start, end, duration) {
    let startTimestamp = null;
    const step = (timestamp) => {
        if (!startTimestamp) startTimestamp = timestamp;
        const progress = Math.min((timestamp - startTimestamp) / duration, 1);
        
        // Ease-out 효과 (점점 느려지게)
        const easeOutQuart = 1 - Math.pow(1 - progress, 4);
        obj.innerHTML = Math.floor(easeOutQuart * (end - start) + start);
        
        if (progress < 1) {
            window.requestAnimationFrame(step);
        } else {
            obj.innerHTML = end; // 소수점 오차 보정
        }
    };
    window.requestAnimationFrame(step);
}
