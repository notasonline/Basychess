export const SAMPLE_DATABASE_NAME = "Base Demonstrativa Basychess";
export const SAMPLE_DATABASE_DESC =
  "Partidas ilustrativas de abertura, meio-jogo e finais com diferentes ratings (1800–2780) e títulos FIDE (GM, IM, FM) para testar filtros, árvore de lances e relatórios.";

export const SAMPLE_PGN_GAMES: string[] = [
  `[Event "Torneio Internacional Basychess"]
[Site "Sao Paulo BRA"]
[Date "2025.05.14"]
[Round "1"]
[White "Silva, Rafael"]
[Black "Kovacs, Viktor"]
[Result "1-0"]
[WhiteElo "2745"]
[BlackElo "2710"]
[WhiteTitle "GM"]
[BlackTitle "GM"]
[ECO "C50"]
[Opening "Italian Game: Giuoco Piano"]

1. e4 {Lance clássico controlando o centro. [%cal Ge2e4,Ge4d5,Ge4f5] [%csl Gd5,Gf5]} 1... e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d3 d6 6. O-O O-O 7. Re1 a6 8. Bb3 Ba7 9. h3 h6 10. Nbd2 Re8 11. Nf1 Be6 12. Ng3 Qd7 13. Bxe6 Rxe6 14. d4 Ree8 15. d5 Ne7 16. Nh4 {As brancas assumem o controle das casas claras na ala do rei. [%cal Gh4f5,Gg3f5] [%csl Gf5]} 16... c6 17. Qf3 cxd5 18. Bxh6 dxe4 19. Nxe4 Nxe4 20. Rxe4 f5 21. Qg3 Nd5 22. Nxf5 Bxf2+ 23. Qxf2 gxh6 24. Rg4+ Kh8 25. Rg7 Qe6 26. Qc2 Nf6 27. Rf1 Rg8 28. Rxb7 1-0`,

  `[Event "Copa Aberta de Mestres"]
[Site "Lisboa POR"]
[Date "2025.03.22"]
[Round "4"]
[White "Mendes, Lucas"]
[Black "Petrov, Andrey"]
[Result "1-0"]
[WhiteElo "2680"]
[BlackElo "2655"]
[WhiteTitle "GM"]
[BlackTitle "GM"]
[ECO "B90"]
[Opening "Sicilian Defense: Najdorf Variation"]

1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 {A variante Najdorf prepara ...e5 e impede invasões em b5. [%csl Gb5,Ge5]} 6. Be3 e5 7. Nb3 Be6 8. f3 Be7 9. Qd2 O-O 10. O-O-O Nbd7 11. g4 b5 12. g5 b4 13. Ne2 Ne8 14. f4 a5 15. f5 a4 16. Nbd4 exd4 17. Nxd4 Bxa2 18. Nc6 Qc7 19. Nxe7+ Kh8 20. g6 Nef6 21. Bd4 Bb3 22. Bd3 Rfe8 23. Nd5 Nxd5 24. exd5 Ne5 25. Bxe5 Rxe5 26. gxf7 Bxd5 27. Rhg1 Bxf7 28. f6 g6 29. Qh6 Rg8 30. Rg3 1-0`,

  `[Event "Grand Prix Sul-Americano"]
[Site "Buenos Aires ARG"]
[Date "2024.11.08"]
[Round "7"]
[White "Almeida, Beatriz"]
[Black "Sorensen, Henrik"]
[Result "1/2-1/2"]
[WhiteElo "2590"]
[BlackElo "2640"]
[WhiteTitle "GM"]
[BlackTitle "GM"]
[ECO "C65"]
[Opening "Ruy Lopez: Berlin Defense"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 Nf6 {Defesa Berlim: sólida e popular entre Grandes Mestres.} 4. d3 Bc5 5. c3 O-O 6. O-O d6 7. h3 a6 8. Ba4 Ba7 9. Re1 h6 10. Nbd2 Re8 11. Nf1 Bd7 12. Ng3 Ne7 13. Bxd7 Qxd7 14. d4 Ng6 15. Be3 exd4 16. Bxd4 Bxd4 17. Qxd4 Re6 18. Rad1 Rae8 19. c4 Qc6 20. b3 Nxe4 21. Nxe4 Rxe4 22. Rxe4 Rxe4 23. Qd3 Re8 24. Nd4 Qe4 25. Qxe4 Rxe4 26. Kf1 Kf8 1/2-1/2`,

  `[Event "Festival de Xadrez Classico"]
[Site "Madrid ESP"]
[Date "2025.01.19"]
[Round "3"]
[White "Kovacs, Viktor"]
[Black "Chen, Wei"]
[Result "0-1"]
[WhiteElo "2710"]
[BlackElo "2760"]
[WhiteTitle "GM"]
[BlackTitle "GM"]
[ECO "D37"]
[Opening "Queen's Gambit Declined"]

1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Nf3 Be7 5. Bf4 O-O 6. e3 c5 7. dxc5 Bxc5 8. Qc2 Nc6 9. a3 Qa5 10. Rd1 Be7 11. Be2 dxc4 12. Bxc4 Nd5 13. Bxd5 exd5 14. O-O Be6 15. Ng5 Bxg5 16. Bxg5 d4 17. Ne4 Bf5 18. exd4 Rfe8 19. f3 Bg6 20. Qc5 Bxe4 21. Qxa5 Nxa5 22. fxe4 Rxe4 23. d5 f6 24. Bf4 Nc4 25. Rf2 Rd8 26. h3 Rd7 27. Kh2 Nb6 28. d6 Nc4 29. Bg3 Kf7 30. Rc2 Ke6 0-1`,

  `[Event "Campeonato Nacional Absoluto"]
[Site "Rio de Janeiro BRA"]
[Date "2024.08.12"]
[Round "5"]
[White "Oliveira, Thiago"]
[Black "Silva, Rafael"]
[Result "0-1"]
[WhiteElo "2445"]
[BlackElo "2745"]
[WhiteTitle "IM"]
[BlackTitle "GM"]
[ECO "E60"]
[Opening "King's Indian Defense"]

1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6 5. Nf3 O-O 6. Be2 e5 7. O-O Nc6 8. d5 Ne7 9. Ne1 Nd7 10. Be3 f5 11. f3 f4 {O avanço típico da Índia do Rei inicia o ataque na ala do rei. [%cal Gf4g3,Gg6g5,Gh7h5]} 12. Bf2 g5 13. Nd3 Ng6 14. c5 Nf6 15. Rc1 Rf7 16. cxd6 cxd6 17. Nb5 a6 18. Na3 Bf8 19. Nc4 Rg7 20. Nb6 Rb8 21. Nxc8 Rxc8 22. Qb3 h5 23. Rxc8 Qxc8 24. Rc1 Qd7 25. Bb6 g4 26. Rc7 Qe8 27. Rxg7+ Kxg7 28. Qc4 Nh4 29. Qc7+ Kg6 30. Bf2 gxf3 31. gxf3 Qa4 0-1`,

  `[Event "Aberto de Outono"]
[Site "Curitiba BRA"]
[Date "2024.04.10"]
[Round "2"]
[White "Ferreira, Camila"]
[Black "Santos, Bruno"]
[Result "1-0"]
[WhiteElo "2320"]
[BlackElo "2290"]
[WhiteTitle "FM"]
[BlackTitle "FM"]
[ECO "C02"]
[Opening "French Defense: Advance Variation"]

1. e4 e6 2. d4 d5 3. e5 c5 4. c3 Nc6 5. Nf3 Qb6 6. a3 c4 7. Nbd2 Na5 8. Be2 Bd7 9. O-O Ne7 10. Rb1 Qc7 11. Re1 h6 12. Nf1 O-O-O 13. Bf4 g5 14. Bg3 Kb8 15. N3d2 Nc8 16. Bh5 Be8 17. f4 gxf4 18. Bxf4 Nb6 19. Ne3 Ba4 20. Qf3 Rd7 21. Rf1 Nb3 22. Nxb3 Bxb3 23. Bg3 Rh7 24. Ng4 Bc2 25. Rbc1 Be4 26. Qf2 Bg7 27. Nf6 Bxf6 28. Qxf6 1-0`,

  `[Event "Torneio de Mestres Jovens"]
[Site "Belo Horizonte BRA"]
[Date "2025.02.05"]
[Round "6"]
[White "Chen, Wei"]
[Black "Almeida, Beatriz"]
[Result "1-0"]
[WhiteElo "2760"]
[BlackElo "2590"]
[WhiteTitle "GM"]
[BlackTitle "GM"]
[ECO "B12"]
[Opening "Caro-Kann Defense: Advance Variation"]

1. e4 c6 2. d4 d5 3. e5 Bf5 4. Nf3 e6 5. Be2 c5 6. Be3 cxd4 7. Nxd4 Ne7 8. c4 Nbc6 9. Qa4 Qd7 10. Nc3 Nxd4 11. Qxd7+ Kxd7 12. Bxd4 dxc4 13. Bxc4 Nc6 14. O-O-O Kc7 15. Nb5+ Kb8 16. Bc3 Bc5 17. Nd6 Bg6 18. Rd2 a6 19. Rhd1 b5 20. Be2 Kc7 21. Bf3 Rab8 22. Ne4 Bxe4 23. Bxe4 Rbd8 24. Rxd8 Rxd8 25. Rxd8 Nxd8 26. f4 1-0`,

  `[Event "Liga Regional de Clubes"]
[Site "Campinas BRA"]
[Date "2023.09.17"]
[Round "3"]
[White "Costa, Marcelo"]
[Black "Nogueira, Pedro"]
[Result "1-0"]
[WhiteElo "1940"]
[BlackElo "1885"]
[WhiteTitle ""]
[BlackTitle ""]
[ECO "D00"]
[Opening "London System"]

1. d4 d5 2. Bf4 Nf6 3. e3 e6 4. Nf3 c5 5. c3 Nc6 6. Nbd2 Bd6 7. Bg3 O-O 8. Bd3 Qe7 9. Ne5 Nd7 10. f4 f6 11. Qh5 {Ameaça direta em h7 aproveitando a falta de defensores. [%cal Gh5h7,Gd3h7] [%csl Rh7]} 11... f5 12. Bh4 Qe8 13. Qe2 Nf6 14. O-O Ne4 15. Ndf3 Bd7 16. Nxc6 Bxc6 17. Ne5 Rc8 18. Bxe4 dxe4 19. Rad1 cxd4 20. Rxd4 Bc5 21. Rd2 Rc7 22. Rfd1 Bb6 23. Rd8 1-0`,

  `[Event "Liga Regional de Clubes"]
[Site "Campinas BRA"]
[Date "2023.10.02"]
[Round "6"]
[White "Nogueira, Pedro"]
[Black "Ribeiro, Ana"]
[Result "0-1"]
[WhiteElo "1885"]
[BlackElo "2050"]
[WhiteTitle ""]
[BlackTitle "CM"]
[ECO "B01"]
[Opening "Scandinavian Defense"]

1. e4 d5 2. exd5 Qxd5 3. Nc3 Qa5 4. d4 Nf6 5. Nf3 c6 6. Bc4 Bf5 7. Bd2 e6 8. Qe2 Bb4 9. O-O-O Nbd7 10. a3 Bxc3 11. Bxc3 Qc7 12. Kb1 O-O 13. h3 b5 14. Bd3 Bxd3 15. Qxd3 a5 16. b3 b4 17. axb4 axb4 18. Bxb4 Rfb8 19. Bc3 Nd5 20. Bb2 Qa5 21. c4 Nb4 22. Qc3 Qa2+ 23. Kc1 c5 0-1`,

  `[Event "Torneio Internacional Basychess"]
[Site "Sao Paulo BRA"]
[Date "2025.05.16"]
[Round "3"]
[White "Petrov, Andrey"]
[Black "Mendes, Lucas"]
[Result "1/2-1/2"]
[WhiteElo "2655"]
[BlackElo "2680"]
[WhiteTitle "GM"]
[BlackTitle "GM"]
[ECO "A28"]
[Opening "English Opening: Four Knights System"]

1. c4 e5 2. Nc3 Nf6 3. Nf3 Nc6 4. e3 Bb4 5. Qc2 Bxc3 6. Qxc3 Qe7 7. a3 d5 8. cxd5 Nxd5 9. Qc2 O-O 10. d3 a5 11. b3 f5 12. Bb2 Bd7 13. Be2 Rae8 14. O-O Kh8 15. Rfe1 Nf6 16. Rac1 e4 17. dxe4 Nxe4 18. Nd4 Nxd4 19. Bxd4 Bc6 20. Bf3 Qxa3 21. Bc5 Qxc5 22. Qxc5 Nxc5 23. Bxc6 bxc6 24. Rxc5 Rb8 25. Rxa5 Rxb3 1/2-1/2`,

  `[Event "Copa Universitaria"]
[Site "Porto Alegre BRA"]
[Date "2022.06.25"]
[Round "1"]
[White "Ribeiro, Ana"]
[Black "Costa, Marcelo"]
[Result "1-0"]
[WhiteElo "2050"]
[BlackElo "1940"]
[WhiteTitle "CM"]
[BlackTitle ""]
[ECO "C42"]
[Opening "Petrov's Defense"]

1. e4 e5 2. Nf3 Nf6 3. Nxe5 d6 4. Nf3 Nxe4 5. d4 d5 6. Bd3 Nc6 7. O-O Be7 8. c4 Nb4 9. Be2 O-O 10. Nc3 Bf5 11. a3 Nxc3 12. bxc3 Nc6 13. Re1 Re8 14. cxd5 Qxd5 15. Bf4 Rac8 16. c4 Qd7 17. d5 Na5 18. Ne5 Qd8 19. Qa4 b6 20. Nc6 Nxc6 21. dxc6 Bf6 22. Rad1 Qe7 23. Be3 1-0`,

  `[Event "Super Torneio Blitz Online"]
[Site "Lichess"]
[Date "2026.01.10"]
[Round "9"]
[White "Sorensen, Henrik"]
[Black "Silva, Rafael"]
[Result "0-1"]
[WhiteElo "2640"]
[BlackElo "2745"]
[WhiteTitle "GM"]
[BlackTitle "GM"]
[ECO "B33"]
[Opening "Sicilian Defense: Sveshnikov Variation"]

1. e4 c5 2. Nf3 Nc6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 e5 6. Ndb5 d6 7. Bg5 a6 8. Na3 b5 9. Nd5 Be7 10. Bxf6 Bxf6 11. c3 O-O 12. Nc2 Bg5 13. a4 bxa4 14. Rxa4 a5 15. Bc4 Rb8 16. b3 Kh8 17. O-O f5 18. exf5 Bxf5 19. Nce3 Bg6 20. Bd3 Bxd3 21. Qxd3 Rxb3 22. Qc4 Rb7 23. Qxc6 Rbf7 24. Ra2 h5 0-1`,
];
