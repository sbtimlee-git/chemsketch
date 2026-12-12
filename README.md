# ChemSketch — Standalone 2D Chemical Structure Editor

- **Live Web App**: https://sbtimlee-git.github.io/chemsketch/
- **Repository**: https://github.com/sbtimlee-git/chemsketch

ChemDraw 스타일의 독립 실행형 웹 화학 구조 드로잉 프로그램입니다. 추후 **DockStudio(Streamlit)** 또는 다른 웹 앱 내부에 리간드 스케처로 바로 임베드할 수 있도록 모듈형 구조와 양방향 브릿지(`Streamlit Custom Component v1` + `postMessage`)를 기본 내장하고 있습니다.

## 주요 기능

- **스마트 탄소 결합선 & 입체화학 그리기**:
  - 단일(`1`), 이중(`2`, 인접 결합 연속 선 스타일), 삼중(`3`, 단일결합에서 180° 직선 연장), Wedge(`W`), Dash(`D`) 입체 결합 및 지그재그 탄소 사슬(`K`)
  - 기존 원자 클릭 시 **120° 자동 지그재그 연장**, 드래그 시 **15° 각도 스냅** 및 기존 원자 자석 스냅(고리 닫기)
  - **IUPAC CIP 입체화학 자동 판별**: 카이랄 중심 `(R)`/`(S)` 및 이중결합 `(E)`/`(Z)` 실시간 표시 토글
- **원자 및 작용기(Superatom) 표시**:
  - `C, N, O, S, P, F, Cl, Br, I, B, Si, H` 팔레트 + 원자 호버 키보드 즉시 치환, 숨겨진 탄소에 `C` 재입력 시 명시적 `CH₃/CH₂/CH/C` 표기 토글
  - 편집 시 원자가 기반 수소(H) 개수 자동 조정 (`NH₂ → NH → N`, `OH → O`, `CHO → CO`, `NHAc → NAc`) 및 원소/작용기 제거 시 카본체인 유지
  - 18종 작용기 프리셋 지원 (분자량·SMILES·MOL 내보내기 시 자동 화학 확장, 더블클릭으로 개별 원자 펼치기)
- **고리 & 의약화학(MedChem) 스캐폴드 템플릿**:
  - 기본 고리 9종(3~8원 고리, Benzene, Pyridine, Naphthalene) + **헤테로고리 스캐폴드 10종**(Piperidine, Piperazine, Morpholine, Pyrrolidine, THF, Imidazole, Pyrazole, Thiazole, Indole, Quinoline)
  - 빈 공간 배치, 기존 결합 축합, 기존 원자 꼭짓점 결합 실시간 고스트 프리뷰
- **편집 생산성 & 반응식 주석**:
  - 캔버스 우클릭 지우개 ↔ 단일결합 토글, 선택 영역 드래그 회전 / 30° 회전 / 좌우·상하 반전(Wedge↔Dash 입체 자동 보정)
  - `Ctrl+C` / `Ctrl+V` 복사·붙여넣기, `Ctrl+A` 전체 선택, `localStorage` 자동 저장 및 복구
  - 반응 화살표(`→`, 더블클릭으로 위/아래 반응 조건 입력), `+` 기호, 텍스트 주석(SVG/PNG 내보내기 포함)
- **실시간 분자량·MedChem 물성 & 불러오기/내보내기**:
  - Hill 분자식, 분자량(MW), 정확 질량(Exact Mass), `cLogP`, `TPSA`, `HBD/HBA`, Lipinski Rule of 5, Canonical SMILES
  - **PubChem 실시간 화합물 이름/CAS 검색**, SMILES(2D 자동 배치), MOL/SDF, JSON 불러오기 + SMILES/MOL/SDF/SVG/PNG(3x)/공유 링크 복사 내보내기

## 실행 및 빌드

```bash
npm install
npm run dev      # 로컬 개발 서버 실행 (http://localhost:5173)
npm test         # 화학 엔진/MOLfile/고리 축합 단위 테스트 실행
npm run build    # 프로덕션 정적 빌드 (dist/ 생성)
```

## DockStudio (Streamlit) 연동 방법

`ChemSketch`는 빌드 결과물(`dist/`)을 Streamlit Custom Component로 바로 붙일 수 있도록 `src/bridge/embedBridge.ts`에 `streamlit:componentReady` / `streamlit:render` / `streamlit:setComponentValue` 프로토콜을 내장하고 있습니다.

1. `npm run build`로 `dist/` 폴더를 생성한 뒤 `dockstudio/src/dockstudio/sketcher_dist/`로 복사합니다.
2. DockStudio의 `app.py`에서 아래와 같이 컴포넌트를 선언하면, 사용자가 구조를 그린 뒤 **"DockStudio 적용"** 버튼을 누르는 즉시 `{ smiles, molfile, sdf, formula, molecularWeight }`가 Python으로 전달되어 `prepare_ligand_from_smiles` 또는 `prepare_ligand_from_sdf`에 바로 연결됩니다.

```python
import streamlit.components.v1 as components

_chemsketch = components.declare_component("chemsketch", path="src/dockstudio/sketcher_dist")

result = _chemsketch(smiles=default_smiles, height=640, key="ligand_sketcher")
if result and result.get("smiles"):
    lig = prepare_ligand_from_smiles(smiles=result["smiles"], name=result.get("name", "sketched_ligand"))
```

또는 별도 React 앱에서는 `<ChemSketchEditor initialSmiles="..." onExport={(payload) => ...} />` 컴포넌트를 직접 import할 수 있습니다.

## 보안 및 로컬 처리 (Local-Only Privacy)

- 모든 분자 드로잉, 입체화학(R/S, E/Z) 판별, 2D 구조 정리, SMILES/MOL 변환, 분자량·cLogP·TPSA·Ro5 계산은 **100% 브라우저 로컬(OpenChemLib)** 에서 수행되며 **그린 구조가 외부 서버로 자동 전송되지 않습니다.**
- **IUPAC Name 조회**, **CAS 번호 검색**, **PubChem 화합물 검색** 기능은 사용자가 해당 조회 버튼을 **직접 클릭한 경우에만** 외부 공개 API(PubChem / NIH CACTUS)로 요청합니다. 기밀 화합물을 다룰 때는 조회 버튼을 누르지 않으면 어떠한 구조 정보도 네트워크로 나가지 않습니다.

## 라이선스 및 오픈소스 고지 (License & Third-Party Notices)

- 본 프로젝트는 **[MIT License](./LICENSE)** 를 따릅니다.
- 사용된 오픈소스 라이브러리의 상세 라이선스 고지는 **[THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)** 를 참고하세요:
  - **OpenChemLib** (`openchemlib`) — BSD-3-Clause
  - **React / React DOM** (`react`, `react-dom`) — MIT
  - **Lucide React** (`lucide-react`) — ISC / MIT (Feather Icons)

