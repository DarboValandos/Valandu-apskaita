const Index = () => {
  // Nukreipimo logika perkelta į AuthWrapper komponentą.
  // Šis puslapis dabar veikia kaip įkėlimo ekranas, kol AuthWrapper nustato vartotojo būseną.
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50 text-gray-800 p-4">
      <div className="text-center bg-white p-8 rounded-lg shadow-lg max-w-md w-full">
        <h1 className="text-4xl font-extrabold text-blue-600 mb-4">Kraunama...</h1>
        <p className="text-xl text-gray-700 mb-6">
          Prašome palaukti, kol būsite nukreipti.
        </p>
      </div>
    </div>
  );
};

export default Index;