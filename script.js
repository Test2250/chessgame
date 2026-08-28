const boardEl = document.getElementById('board');
const moveListEl = document.getElementById('moveList');
const moveCountEl = document.getElementById('moveCount');
const turnBadgeEl = document.getElementById('turnBadge');
const gameStatusEl = document.getElementById('gameStatus');

const files = ['a','b','c','d','e','f','g','h'];
const backRank = ['r','n','b','q','k','b','n','r'];
const symbols = {
  w: { k:'♔', q:'♕', r:'♖', b:'♗', n:'♘', p:'♙' },
  b: { k:'♚', q:'♛', r:'♜', b:'♝', n:'♞', p:'♟' }
};

let state;

function initialBoard() {
  const b = Array.from({ length: 8 }, () => Array(8).fill(null));
  b[0] = backRank.map(type => ({ color:'b', type }));
  b[1] = Array.from({ length: 8 }, () => ({ color:'b', type:'p' }));
  b[6] = Array.from({ length: 8 }, () => ({ color:'w', type:'p' }));
  b[7] = backRank.map(type => ({ color:'w', type }));
  return b;
}

function newState() {
  return {
    board: initialBoard(),
    turn: 'w',
    selected: null,
    legal: [],
    history: [],
    moves: [],
    enPassant: null,
    castle: { wK:true, wQ:true, bK:true, bQ:true },
    lastMove: null,
    gameOver: false,
    flipped: false,
  };
}

function cloneBoard(board) {
  return board.map(row => row.map(piece => piece ? { ...piece } : null));
}

function snapshot() {
  return JSON.stringify({
    board: state.board,
    turn: state.turn,
    moves: state.moves,
    enPassant: state.enPassant,
    castle: state.castle,
    lastMove: state.lastMove,
    gameOver: state.gameOver
  });
}

function restore(serialized) {
  const s = JSON.parse(serialized);
  state.board = s.board;
  state.turn = s.turn;
  state.moves = s.moves;
  state.enPassant = s.enPassant;
  state.castle = s.castle;
  state.lastMove = s.lastMove;
  state.gameOver = s.gameOver;
  state.selected = null;
  state.legal = [];
  render();
}

function inBounds(r,c) { return r >= 0 && r < 8 && c >= 0 && c < 8; }
function opposite(color) { return color === 'w' ? 'b' : 'w'; }
function coord(r,c) { return `${files[c]}${8-r}`; }

function findKing(board, color) {
  for (let r=0; r<8; r++) for (let c=0; c<8; c++) {
    const p = board[r][c];
    if (p?.color === color && p.type === 'k') return [r,c];
  }
  return null;
}

function isSquareAttacked(board, r, c, byColor) {
  const pawnDir = byColor === 'w' ? -1 : 1;
  for (const dc of [-1,1]) {
    const rr = r - pawnDir, cc = c - dc;
    if (inBounds(rr,cc) && board[rr][cc]?.color === byColor && board[rr][cc].type === 'p') return true;
  }
  const knightDeltas = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
  for (const [dr,dc] of knightDeltas) {
    const rr=r+dr,cc=c+dc;
    if (inBounds(rr,cc) && board[rr][cc]?.color===byColor && board[rr][cc].type==='n') return true;
  }
  const diagonals = [[-1,-1],[-1,1],[1,-1],[1,1]];
  for (const [dr,dc] of diagonals) {
    let rr=r+dr,cc=c+dc;
    while (inBounds(rr,cc)) {
      const p=board[rr][cc];
      if (p) { if (p.color===byColor && (p.type==='b'||p.type==='q')) return true; break; }
      rr+=dr; cc+=dc;
    }
  }
  const lines = [[-1,0],[1,0],[0,-1],[0,1]];
  for (const [dr,dc] of lines) {
    let rr=r+dr,cc=c+dc;
    while (inBounds(rr,cc)) {
      const p=board[rr][cc];
      if (p) { if (p.color===byColor && (p.type==='r'||p.type==='q')) return true; break; }
      rr+=dr; cc+=dc;
    }
  }
  for (let dr=-1; dr<=1; dr++) for (let dc=-1; dc<=1; dc++) {
    if (!dr && !dc) continue;
    const rr=r+dr,cc=c+dc;
    if (inBounds(rr,cc) && board[rr][cc]?.color===byColor && board[rr][cc].type==='k') return true;
  }
  return false;
}

function inCheck(board, color) {
  const king = findKing(board,color);
  return king ? isSquareAttacked(board, king[0], king[1], opposite(color)) : true;
}

function pseudoMoves(board, r, c, includeCastling = true) {
  const p = board[r][c];
  if (!p) return [];
  const moves=[];
  const push=(rr,cc,extra={}) => {
    if (!inBounds(rr,cc)) return;
    const target=board[rr][cc];
    if (!target || target.color !== p.color) moves.push({ from:[r,c], to:[rr,cc], ...extra });
  };

  if (p.type==='p') {
    const dir=p.color==='w' ? -1 : 1;
    const start=p.color==='w' ? 6 : 1;
    const one=r+dir;
    if (inBounds(one,c) && !board[one][c]) {
      moves.push({from:[r,c],to:[one,c]});
      const two=r+2*dir;
      if (r===start && !board[two][c]) moves.push({from:[r,c],to:[two,c]});
    }
    for (const dc of [-1,1]) {
      const rr=r+dir,cc=c+dc;
      if (!inBounds(rr,cc)) continue;
      if (board[rr][cc] && board[rr][cc].color !== p.color) moves.push({from:[r,c],to:[rr,cc]});
      else if (state.enPassant && state.enPassant[0]===rr && state.enPassant[1]===cc) moves.push({from:[r,c],to:[rr,cc],enPassant:true});
    }
  } else if (p.type==='n') {
    [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]].forEach(([dr,dc])=>push(r+dr,c+dc));
  } else if (p.type==='b' || p.type==='r' || p.type==='q') {
    const dirs=[];
    if (p.type==='b'||p.type==='q') dirs.push(...[[-1,-1],[-1,1],[1,-1],[1,1]]);
    if (p.type==='r'||p.type==='q') dirs.push(...[[-1,0],[1,0],[0,-1],[0,1]]);
    for (const [dr,dc] of dirs) {
      let rr=r+dr,cc=c+dc;
      while(inBounds(rr,cc)) {
        const target=board[rr][cc];
        if (!target) moves.push({from:[r,c],to:[rr,cc]});
        else { if (target.color!==p.color) moves.push({from:[r,c],to:[rr,cc]}); break; }
        rr+=dr; cc+=dc;
      }
    }
  } else if (p.type==='k') {
    for(let dr=-1;dr<=1;dr++) for(let dc=-1;dc<=1;dc++) if(dr||dc) push(r+dr,c+dc);
    if (includeCastling) {
      const enemy=opposite(p.color);
      const row=p.color==='w'?7:0;
      if (r===row && c===4 && !inCheck(board,p.color)) {
        const canK=state.castle[p.color+'K'] && !board[row][5] && !board[row][6] && board[row][7]?.type==='r' && board[row][7]?.color===p.color && !isSquareAttacked(board,row,5,enemy) && !isSquareAttacked(board,row,6,enemy);
        const canQ=state.castle[p.color+'Q'] && !board[row][1] && !board[row][2] && !board[row][3] && board[row][0]?.type==='r' && board[row][0]?.color===p.color && !isSquareAttacked(board,row,3,enemy) && !isSquareAttacked(board,row,2,enemy);
        if (canK) moves.push({from:[r,c],to:[row,6],castle:'K'});
        if (canQ) moves.push({from:[r,c],to:[row,2],castle:'Q'});
      }
    }
  }
  return moves;
}

function applyMove(board, move) {
  const next=cloneBoard(board);
  const [fr,fc]=move.from,[tr,tc]=move.to;
  const piece=next[fr][fc];
  const captured=next[tr][tc];
  next[fr][fc]=null;
  if (move.enPassant) next[fr][tc]=null;
  next[tr][tc]={...piece};
  if (piece.type==='p' && (tr===0 || tr===7)) next[tr][tc]={...next[tr][tc],type:'q'};
  if (move.castle==='K') {
    next[tr][5]=next[tr][7]; next[tr][7]=null;
  }
  if (move.castle==='Q') {
    next[tr][3]=next[tr][0]; next[tr][0]=null;
  }
  return {board:next,captured};
}

function legalMovesFor(r,c) {
  const p=state.board[r][c];
  if (!p || p.color!==state.turn) return [];
  return pseudoMoves(state.board,r,c,true).filter(m=>!inCheck(applyMove(state.board,m).board,p.color));
}

function allLegalMoves(color) {
  const oldTurn=state.turn;
  state.turn=color;
  const result=[];
  for(let r=0;r<8;r++) for(let c=0;c<8;c++) if(state.board[r][c]?.color===color) result.push(...legalMovesFor(r,c));
  state.turn=oldTurn;
  return result;
}

function notation(move, piece, captured) {
  const to=coord(move.to[0],move.to[1]);
  if (move.castle==='K') return 'O-O';
  if (move.castle==='Q') return 'O-O-O';
  let n = piece.type==='p' ? '' : piece.type.toUpperCase();
  if (captured || move.enPassant) {
    if (piece.type==='p') n += files[move.from[1]];
    n += 'x';
  }
  n += to;
  if (piece.type==='p' && (move.to[0]===0 || move.to[0]===7)) n += '=Q';
  return n;
}

function refreshStatus(lastMoveText='') {
  const colorName=state.turn==='w'?'White':'Black';
  const check=inCheck(state.board,state.turn);
  const legal=allLegalMoves(state.turn);
  if (legal.length===0) {
    state.gameOver=true;
    if (check) {
      turnBadgeEl.textContent=`Checkmate — ${state.turn==='w'?'Black':'White'} wins`;
      gameStatusEl.textContent=`${colorName} is in checkmate.`;
    } else {
      turnBadgeEl.textContent='Stalemate';
      gameStatusEl.textContent='Draw by stalemate.';
    }
  } else {
    state.gameOver=false;
    turnBadgeEl.textContent=`${colorName} to move`;
    gameStatusEl.textContent=check ? `${colorName} is in check.` : (lastMoveText || 'Make your move.');
  }
}

function makeMove(move) {
  state.history.push(snapshot());
  const piece=state.board[move.from[0]][move.from[1]];
  const target=state.board[move.to[0]][move.to[1]];
  const result=applyMove(state.board,move);
  state.board=result.board;
  state.enPassant=null;
  if (piece.type==='p' && Math.abs(move.to[0]-move.from[0])===2) state.enPassant=[(move.from[0]+move.to[0])/2,move.from[1]];
  if (piece.type==='k') { state.castle[piece.color+'K']=false; state.castle[piece.color+'Q']=false; }
  if (piece.type==='r') {
    if (piece.color==='w' && move.from[0]===7 && move.from[1]===7) state.castle.wK=false;
    if (piece.color==='w' && move.from[0]===7 && move.from[1]===0) state.castle.wQ=false;
    if (piece.color==='b' && move.from[0]===0 && move.from[1]===7) state.castle.bK=false;
    if (piece.color==='b' && move.from[0]===0 && move.from[1]===0) state.castle.bQ=false;
  }
  if (target?.type==='r') {
    if (target.color==='w' && move.to[0]===7 && move.to[1]===7) state.castle.wK=false;
    if (target.color==='w' && move.to[0]===7 && move.to[1]===0) state.castle.wQ=false;
    if (target.color==='b' && move.to[0]===0 && move.to[1]===7) state.castle.bK=false;
    if (target.color==='b' && move.to[0]===0 && move.to[1]===0) state.castle.bQ=false;
  }
  const text=notation(move,piece,target || (move.enPassant ? {type:'p'} : null));
  state.moves.push(text);
  state.lastMove={from:move.from,to:move.to};
  state.turn=opposite(state.turn);
  state.selected=null; state.legal=[];
  refreshStatus(`Last move: ${text}`);
  render();
}

function clickSquare(r,c) {
  if (state.gameOver) return;
  const chosen=state.legal.find(m=>m.to[0]===r&&m.to[1]===c);
  if (state.selected && chosen) return makeMove(chosen);
  if (state.board[r][c]?.color===state.turn) {
    state.selected=[r,c]; state.legal=legalMovesFor(r,c); render();
  } else {
    state.selected=null; state.legal=[]; render();
  }
}

function render() {
  boardEl.innerHTML='';
  const rows=state.flipped?[...Array(8).keys()].reverse():[...Array(8).keys()];
  const cols=state.flipped?[...Array(8).keys()].reverse():[...Array(8).keys()];
  rows.forEach(r=>cols.forEach(c=>{
    const button=document.createElement('button');
    button.className=`square ${(r+c)%2===0?'light':'dark'}`;
    button.setAttribute('role','gridcell');
    button.setAttribute('aria-label',`${coord(r,c)} ${state.board[r][c] ? state.board[r][c].type : 'empty'}`);
    if (state.selected?.[0]===r && state.selected?.[1]===c) button.classList.add('selected');
    if (state.lastMove && ((state.lastMove.from[0]===r&&state.lastMove.from[1]===c)||(state.lastMove.to[0]===r&&state.lastMove.to[1]===c))) button.classList.add('last-move');
    if (inCheck(state.board,state.turn) && state.board[r][c]?.color===state.turn && state.board[r][c]?.type==='k') button.classList.add('in-check');
    const move=state.legal.find(m=>m.to[0]===r&&m.to[1]===c);
    if (move) button.classList.add(state.board[r][c]?'capture':'legal');
    const piece=state.board[r][c];
    if(piece) button.textContent=symbols[piece.color][piece.type];
    const rank=document.createElement('span'); rank.className='coords rank'; rank.textContent=8-r; button.appendChild(rank);
    const file=document.createElement('span'); file.className='coords file'; file.textContent=files[c]; button.appendChild(file);
    button.addEventListener('click',()=>clickSquare(r,c));
    boardEl.appendChild(button);
  }));
  moveListEl.innerHTML='';
  for(let i=0;i<state.moves.length;i+=2){
    const row=document.createElement('div'); row.className='move-row';
    row.innerHTML=`<span class="move-no">${Math.floor(i/2)+1}.</span><span>${state.moves[i]||''}</span><span>${state.moves[i+1]||''}</span>`;
    moveListEl.appendChild(row);
  }
  moveCountEl.textContent=`${state.moves.length} move${state.moves.length===1?'':'s'}`;
  moveListEl.scrollTop=moveListEl.scrollHeight;
}

document.getElementById('newGame').addEventListener('click',()=>{ state=newState(); refreshStatus(); render(); });
document.getElementById('undoMove').addEventListener('click',()=>{
  const previous=state.history.pop();
  if (previous) restore(previous);
});
document.getElementById('flipBoard').addEventListener('click',()=>{ state.flipped=!state.flipped; render(); });

state=newState();
refreshStatus();
render();
